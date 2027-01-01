'use strict';
// ============================================================================
// test/g4-RADAR-INSIDE-REQUEST.test.js — RADAR-INSIDE-REQUEST
// (قرار محمد ٢٨ ديسمبر ٢٠٢٦ — رسالة 282580503: «إما يفتح طلب فقط».)
// القاعدة: `portal/trucks/nearby` بيشتغل **جوه إنشاء الطلب بس**؛ من غير طلب
// مفتوح/مسودة على حساب العميل ⇒ ٤٠٣. وجوه الطلب الرد **نقط** بس:
// مفيش لوحة · مفيش كود عربية · مفيش نوع · مفيش حمولة · مفيش اسم مالك · مفيش سعر · مفيش عدد دقيق.
// ده استثناء محدود على قرار ١٩ ديسمبر، مش إلغاء له.
// التشغيل: node test/g4-RADAR-INSIDE-REQUEST.test.js
// ============================================================================
const path = require('node:path'); const fs = require('node:fs'); const os = require('node:os');
const DIR = path.join(os.homedir(), '.dz-test-radar-inreq');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db'); const PT = require('../portal');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const cols = (t) => new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES(' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])).lastInsertRowid; };

// ---- الفيكستشر بنفس نمط تستات البوابة الشغالة (uj-portal-fields-01): طرف نشط + مستخدم مربوط ----
const P = 'CD-RIR';
ins('parties', { code: P, name: 'عميل الرادار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000399', client_class: 'فرد', national_id: '29001011234517' });
try { db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(P); } catch (e) { }
const UID = Number(ins('users', { username: 'rir_client', name: 'عميل الرادار', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P }));
db.exec('CREATE TABLE IF NOT EXISTS driver_links (truck TEXT, driver TEXT, status TEXT)');
db.exec('CREATE TABLE IF NOT EXISTS device_locs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, did TEXT, lat REAL, lng REAL, ts TEXT)');
try { db.exec('ALTER TABLE trucks ADD COLUMN rated_capacity_ton REAL'); } catch (e) { }
try { db.exec('ALTER TABLE drivers ADD COLUMN user_id INTEGER'); } catch (e) { }

const nowIso = new Date().toISOString(), oldIso = new Date(Date.now() - 30 * 60000).toISOString();
const mkDriver = (code, uname) => {
  const uid = Number(ins('users', { username: uname, name: uname, role: 'driver', party: code, salt: 's', hash: 'h', active: 1, must_change: 0 }));
  ins('drivers', { code, name: uname, status: 'نشط', approval: 'معتمد', user_id: uid });
  return uid;
};
const u1 = mkDriver('DR-RIR1', 'rir_d1'), u2 = mkDriver('DR-RIR2', 'rir_d2'), u3 = mkDriver('DR-RIR3', 'rir_d3');
ins('trucks', { code: 'TR-RIR1', type: 'تريلا ستارة', plate: 'س ط ص 1111', rated_capacity_ton: 30, status: 'متاحة' });
ins('trucks', { code: 'TR-RIR2', type: 'تريلا ستارة', plate: 'س ط ص 2222', rated_capacity_ton: 30, status: 'متاحة' });
ins('trucks', { code: 'TR-RIR3', type: 'تريلا فرش', plate: 'س ط ص 3333', rated_capacity_ton: 30, status: 'متاحة' });
for (const [t, d] of [['TR-RIR1', 'DR-RIR1'], ['TR-RIR2', 'DR-RIR2'], ['TR-RIR3', 'DR-RIR3']]) ins('driver_links', { truck: t, driver: d, status: 'active' });
ins('device_locs', { user_id: u1, lat: 30.05, lng: 31.24, ts: nowIso });   // جديدة وبدون نقلة ⇒ تظهر
ins('device_locs', { user_id: u2, lat: 30.06, lng: 31.25, ts: oldIso });   // قديمة ⇒ متظهرش
ins('device_locs', { user_id: u3, lat: 30.07, lng: 31.26, ts: nowIso });   // عليها نقلة ⇒ متظهرش
ins('operations', { code: 'OP-RIR3', status: 'في الطريق', approval: 'معتمد', truck: 'TR-RIR3', start_date: '2026-12-28' });
D.bump();

const call = async (query) => {
  let out = null, code = 200;
  const ctx = {
    req: { url: '/api/portal/trucks/nearby' + (query || ''), headers: {} }, res: {}, p: ['portal', 'trucks', 'nearby'], method: 'GET',
    u: db.prepare('SELECT * FROM users WHERE id=?').get(UID), send: (r, c, b) => { out = b; code = c; },
    readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }),
  };
  try { await PT.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message, code: e.code }; }
  return { code, out };
};

(async () => {
  // ١) من غير طلب ⇒ ٤٠٣
  let r = await call('?lat=30.0444&lng=31.2357');
  ok(r.code === 403, 'من غير طلب مفتوح ⇒ ٤٠٣', String(r.code) + ' ' + JSON.stringify(r.out).slice(0, 90));
  ok(r.out && r.out.code === 'RADAR_NEEDS_REQUEST', 'الكود مفهوم للعميل: RADAR_NEEDS_REQUEST', r.out && r.out.code);

  // ٢) مع طلب مسودة ⇒ ٢٠٠ ونقطة واحدة
  ins('offers', { code: 'OF-RIR1', client: P, status: 'مسودة', date: '2026-12-28', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', approval: 'بانتظار موافقة الشركة' });
  D.bump();
  r = await call('?lat=30.0444&lng=31.2357');
  ok(r.code === 200, 'مع طلب مسودة ⇒ ٢٠٠', String(r.code) + ' ' + JSON.stringify(r.out).slice(0, 90));
  const pts = (r.out && r.out.points) || [];
  ok(pts.length === 1, 'نقطة واحدة بس (القديمة واللي عليها نقلة مش ظاهرين)', String(pts.length));
  const p0 = pts[0] || {};
  ok(typeof p0.lat === 'number' && typeof p0.lng === 'number', 'النقطة فيها إحداثيات', JSON.stringify({ lat: p0.lat, lng: p0.lng }));
  ok(typeof p0.distance_km === 'number' && p0.distance_km >= 0, 'المسافة محسوبة', String(p0.distance_km));
  ok(typeof p0.minutes_ago === 'number' && p0.minutes_ago <= 10, 'عمر النبضة ظاهر', String(p0.minutes_ago));

  // ٣) اللي كان بيتسرب واتشال — فحص على المفاتيح والنص
  const blob = JSON.stringify(r.out);
  const BANNED = ['plate', 'type', 'tons', 'owner', 'price', 'rating', 'last_seen', 'count', 'trucks'];
  const leaked = BANNED.filter((k) => new RegExp('"' + k + '"').test(blob));
  ok(leaked.length === 0, 'مفيش أي مفتاح ممنوع (لوحة/نوع/حمولة/مالك/سعر/عدد/قايمة عربيات)', leaked.join(','));
  ok(!/TR-RIR1|1111|تريلا/.test(blob), 'مفيش كود عربية ولا لوحة ولا نوع في نص الرد', blob.slice(0, 110));
  ok(!('count' in r.out) && typeof r.out.has_points === 'boolean', 'مفيش عدد دقيق — has_points بس', JSON.stringify(Object.keys(r.out || {})));
  ok(r.out.request === 'OF-RIR1', 'الرد بيقول الرادار اتفتح على أنهي طلب', r.out.request);

  // ٤) الطلب يتقفل ⇒ الرادار يتقفل تاني
  db.prepare("UPDATE offers SET status='تم الاتفاق' WHERE code='OF-RIR1'").run(); D.bump();
  r = await call('?lat=30.0444&lng=31.2357');
  ok(r.code === 403, 'الطلب اتقفل ⇒ ٤٠٣ تاني', String(r.code));
  db.prepare("UPDATE offers SET status='مسودة' WHERE code='OF-RIR1'").run(); D.bump();

  // ٥) التحقق العادي لسه شغال
  r = await call('?lat=30.0444');
  ok(r.code === 400, 'من غير lng ⇒ ٤٠٠', String(r.code));
  r = await call('?lat=30.0444&lng=31.2357&tons=100');
  ok(((r.out && r.out.points) || []).length === 0, 'حمولة أكبر من القدرة ⇒ مفيش نقط');

  console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' — ' + pass + ' passed / ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
