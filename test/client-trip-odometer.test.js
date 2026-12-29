'use strict';
// ============================================================================
// CLIENT-TRIP-ODOMETER — عدّاد الرحلة في رد العميل
//
// العدّاد = **المسافة المقطوعة فعلاً** من نقاط التتبع (`track.odometerOf`).
// **مش مسافة التسعير**: مسافة التسعير مجمّدة على قيمتها وقت الاتفاق، والاتنين مش متلخبطين.
// ومع العدّاد مفيش أي حقل فلوس على سطر النقلة للعميل اللي مش من حقه يشوفها.
//
// التشغيل: node test/client-trip-odometer.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-odometer');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const TR = require('../track');
const PO = require('../portal');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try {
    const prepare = (e, input) => ({ out: Object.assign({}, input) });
    await PO.route({ req, res, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, prepare, readBody: async () => body || {}, bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}
const CLIENT = { username: 'odom1', role: 'portal', name: 'عميل عدّاد', party: 'PT-O', id: 77 };
const PRICING_KM = 100;   // مسافة التسعير المجمّدة — المفروض ما تتغيرش

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-O', 'عميل عدّاد', 'عميل مباشر', 'نشط', t);
  D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,price,distance_km,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run('OF-ODO', t.slice(0, 10), 'PT-O', 'القاهرة', 'أسيوط', 'تم الاتفاق', 5000, PRICING_KM, t);
  D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,calc,c_cur,distance_km,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run('OP-ODO', 'OF-ODO', 'في الطريق', t.slice(0, 10), 5000, 'بالنقلة (مبلغ مقطوع)', 'جنيه', PRICING_KM, t);
  // نقطتين بينهم ~٤٥ كم (خط واحد شمال-جنوب: ١ درجة عرض ≈ ١١١.٢ كم)
  const lat0 = 30.0, step = 45 / 111.2;
  const now = Date.now();
  D.db.prepare('INSERT INTO track_points(operation,lat,lng,ts) VALUES(?,?,?,?)').run('OP-ODO', lat0, 31.0, now - 3600000);
  D.db.prepare('INSERT INTO track_points(operation,lat,lng,ts) VALUES(?,?,?,?)').run('OP-ODO', lat0 + step, 31.0, now - 600000);
  D.bump();

  console.log('== العدّاد: مسافة مقطوعة فعلًا ==');
  const m = TR.odometerOf('OP-ODO');
  ok('العدّاد بيرجّع نقاط ومسافة مقطوعة', m.points === 2 && Math.abs(m.done_km - 45) < 1.5, JSON.stringify({ p: m.points, km: m.done_km }));
  ok('إجمالي العدّاد = مسافة التسعير المجمّدة', m.total_km === PRICING_KM, m.total_km);
  ok('المتبقي = الإجمالي − المقطوع', Math.abs(m.remaining_km - (PRICING_KM - m.done_km)) < 0.02, JSON.stringify({ rem: m.remaining_km, done: m.done_km }));
  ok('النسبة محسوبة من الإجمالي', m.pct === Math.min(100, Math.round((m.done_km / PRICING_KM) * 100)), m.pct);

  console.log('== رد العميل: الحقل بيظهر ومتسمّى صح ==');
  const r = await call(['portal', 'requests', 'OF-ODO'], 'GET', CLIENT);
  ok('رد الطلب ٢٠٠', r.status === 200, JSON.stringify({ s: r.status, e: r.error }));
  const kids = (r.payload && r.payload.children) || [];
  const row = kids.find((k) => k.code === 'OP-ODO');
  ok('سطر النقلة موجود في الرد', !!row, JSON.stringify(kids.map((k) => k.code)));
  ok('الحقل traveled_km بيظهر في سطر النقلة', !!row && typeof row.traveled_km === 'number', row && row.traveled_km);
  ok('traveled_km = المقطوع فعلًا', !!row && Math.abs(row.traveled_km - m.done_km) < 0.01, row && row.traveled_km);
  ok('الاسم بيقول إنه مسافة مقطوعة مش تسعير', !!row && /مقطوعة/.test(String(row.traveled_label || '')) && /مش مسافة التسعير/.test(String(row.traveled_label || '')), row && row.traveled_label);
  ok('مسافة التسعير ما اتغيّرتش (مجمّدة)', D.db.prepare('SELECT distance_km FROM offers WHERE code=?').get('OF-ODO').distance_km === PRICING_KM && D.db.prepare('SELECT distance_km FROM operations WHERE code=?').get('OP-ODO').distance_km === PRICING_KM, 'offer/op distance_km');
  ok('الاتنين مش متلخبطين: العدّاد ≠ مسافة التسعير', !!row && row.traveled_km !== PRICING_KM, JSON.stringify({ traveled: row && row.traveled_km, pricing: PRICING_KM }));

  // ٢٩ ديسمبر ٢٠٢٦ (قرار محمد: العميل يشوف فلوسه own-scope، عبر main):
  //   كان التأكيد القديم «سطر النقلة للعميل بلا أي حقل فلوس» — ده كان بيثبت القاعدة القديمة اللي
  //   منعت العميل من فلوسه. القاعدة الجديدة: صاحب الحساب بيشوف سعر طلبه (نفس قاعدة portal.js:1001
  //   «price-own» من ١٠ ديسمبر)، والمنع باقي وبيتحقق على غير المصرّح له.
  ok('صاحب الحساب بيشوف سعر طلبه', !!row && row.price === 5000, JSON.stringify({ price: row && row.price }));
  const rM = await call(['portal', 'requests', 'OF-ODO'], 'GET', Object.assign({}, CLIENT, { username: 'odom2', id: 78, perms: JSON.stringify({ member: true, accounts: false }) }));
  const rowM = ((rM.payload && rM.payload.children) || []).find((k) => k.code === 'OP-ODO');
  const moneyM = Object.keys(rowM || {}).filter((k) => /price|total|margin|commission|cost|ins_|supplier|profit|amount|invoice/i.test(k));
  ok('غير المصرّح له (موظف بلا accounts) مايشوفش أي حقل فلوس في سطر النقلة', moneyM.length === 0, JSON.stringify(moneyM));

  console.log('== مفيش نقاط ⇒ صفر مش رقم مخترع ==');
  D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,calc,c_cur,distance_km,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run('OP-EMPTY', 'OF-ODO', 'جاري التنفيذ', t.slice(0, 10), 5000, 'بالنقلة (مبلغ مقطوع)', 'جنيه', PRICING_KM, t);
  D.bump();
  const e2 = TR.odometerOf('OP-EMPTY');
  ok('نقلة بلا نقاط ⇒ صفر مقطوع', e2.points === 0 && e2.done_km === 0, JSON.stringify(e2));
  ok('ونسبة صفر مش null', e2.pct === 0, e2.pct);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
