'use strict';
// test/portal-radar-nearby.test.cjs — «رادار» الشاحنات القريبة للعميل.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.RAD_DIR || path.join(require('node:os').homedir(), '.dz-test-radar');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const PT = require('../portal');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
db.exec("CREATE TABLE IF NOT EXISTS driver_links (truck TEXT, driver TEXT, status TEXT)");
// ٢٣ ديسمبر: الجدول الحقيقي فيه ts (INTEGER, epoch ms) مش at — كانت التجهيزة بتعمل جدول بمخطط تاني
// والكود بيقرا ts AS at، فالإدخال كان بيفشل. اتظبط على المخطط الحقيقي (schema.sql).
db.exec("CREATE TABLE IF NOT EXISTS device_locs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, did TEXT, lat REAL NOT NULL, lng REAL NOT NULL, acc REAL, ts INTEGER NOT NULL, ip TEXT)");
try { db.exec('ALTER TABLE trucks ADD COLUMN rated_capacity_ton REAL'); } catch (e) {}
try { db.exec('ALTER TABLE drivers ADD COLUMN user_id INTEGER'); } catch (e) {}
const party = D.insert('parties', { name: 'عميل الرادار', type: 'عميل مباشر', phone: '01000000301', approval: 'معتمد' }, 'test');
const h = D.hashPw('Pw123456!');
const cid = Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run('radar_client','عميل','portal',party,h.salt,h.hash).lastInsertRowid);
const mkDriver = (code, uname) => {
  const uid = Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(uname, uname, 'driver', code, h.salt, h.hash).lastInsertRowid);
  db.prepare('INSERT INTO drivers(code,name,status,approval,user_id) VALUES(?,?,?,?,?)').run(code, uname, 'نشط', 'معتمد', uid);
  return uid;
};
const nowIso = new Date().toISOString(), oldIso = new Date(Date.now() - 30 * 60000).toISOString();
const u1 = mkDriver('DR-R1', 'drv_r1'), u2 = mkDriver('DR-R2', 'drv_r2'), u3 = mkDriver('DR-R3', 'drv_r3');
const cols = db.prepare('PRAGMA table_info(trucks)').all().map((c) => c.name);
const insT = (o) => { const use = Object.keys(o).filter((k) => cols.includes(k)); db.prepare('INSERT INTO trucks(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => o[k])); };
insT({ code: 'TR-N1', type: 'تريلا ستارة', plate: 'A1', rated_capacity_ton: 30, status: 'متاحة' });
insT({ code: 'TR-N2', type: 'تريلا ستارة', plate: 'A2', rated_capacity_ton: 30, status: 'متاحة' });
insT({ code: 'TR-N3', type: 'تريلا فرش', plate: 'A3', rated_capacity_ton: 30, status: 'متاحة' });
for (const [t, d] of [['TR-N1','DR-R1'],['TR-N2','DR-R2'],['TR-N3','DR-R3']]) db.prepare("INSERT INTO driver_links(truck,driver,status) VALUES(?,?,'active')").run(t, d);
db.prepare('INSERT INTO device_locs(user_id,lat,lng,ts) VALUES(?,?,?,?)').run(u1, 30.05, 31.24, Date.parse(nowIso));
db.prepare('INSERT INTO device_locs(user_id,lat,lng,ts) VALUES(?,?,?,?)').run(u2, 30.06, 31.25, Date.parse(oldIso));
db.prepare('INSERT INTO device_locs(user_id,lat,lng,ts) VALUES(?,?,?,?)').run(u3, 30.07, 31.26, Date.parse(nowIso));
const opc = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
const row = { code: 'OP-R3', status: 'في الطريق', approval: 'معتمد', truck: 'TR-N3', start_date: '2026-12-18' };
const use = Object.keys(row).filter((k) => opc.includes(k));
db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));
const call = async (pp, query) => {
  let out = null, code = 200;
  const ctx = { req: { url: '/api/portal/' + pp.join('/') + (query || ''), headers: {} }, res: {}, p: ['portal', ...pp], method: 'GET',
    u: db.prepare('SELECT * FROM users WHERE id=?').get(cid), send: (r, c, b) => { out = b; code = c; },
    readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
  try { await PT.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out };
};
(async () => {
  let r = await call(['trucks','nearby'], '?lat=30.0444&lng=31.2357');
  ok(r.code === 200, 'المسار بيرد ٢٠٠', JSON.stringify(r.out).slice(0,120));
  const codes = (r.out.trucks || []).map((x) => x.code);
  ok(codes.includes('TR-N1'), 'نبضة جديدة وبدون نقلة → ظاهرة');
  ok(!codes.includes('TR-N2'), 'نبضة أقدم من ١٠ دقايق → مش ظاهرة');
  ok(!codes.includes('TR-N3'), 'عليها نقلة مفتوحة → مش ظاهرة');
  const t1 = (r.out.trucks || []).find((x) => x.code === 'TR-N1') || {};
  ok(typeof t1.distance_km === 'number' && t1.distance_km >= 0, 'المسافة محسوبة', String(t1.distance_km));
  ok(!!t1.last_seen && t1.minutes_ago <= 10, 'آخر ظهور ظاهر', String(t1.minutes_ago));
  r = await call(['trucks','nearby'], '?lat=30.0444');
  ok(r.code === 400, 'من غير lng → ٤٠٠', String(r.code));
  r = await call(['trucks','nearby'], '?lat=30.0444&lng=31.2357&tons=100');
  ok((r.out.trucks || []).length === 0, 'حمولة أكبر من القدرة → مفيش نتايج');
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
