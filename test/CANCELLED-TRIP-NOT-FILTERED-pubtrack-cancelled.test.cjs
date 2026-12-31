'use strict';
// CANCELLED-TRIP-NOT-FILTERED — صفحة التتبع العامة للنقلة الملغاة تعرض «ملغاة» بسبب واضح، مش ٤٠٤ ولا رحلة شغالة.
// قرار محمد ٣١ ديسمبر (عبر main): تعرض «ملغاة» بسبب واضح، ومن غير أي بيانات حساسة.
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(require('node:os').homedir(), '.dz-test-cancelpub');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const PT = require('../pubtrack');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
db.exec('CREATE TABLE IF NOT EXISTS track_points (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER)');
for (const c of ['to_place', 'from_place', 'is_test', 'client_price', 'supplier_price', 'driver', 'truck']) { try { db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' TEXT'); } catch (e) {} }
db.prepare("INSERT INTO operations(code,status,approval,from_place,to_place,client_price,supplier_price) VALUES('OP-CXL-1','ملغاة','معتمد','القاهرة','أسيوط','25000','18000')").run();
db.prepare("INSERT INTO operations(code,status,approval,from_place,to_place,client_price,supplier_price) VALUES('OP-LIVE-1','في الطريق','معتمد','القاهرة','أسيوط','25000','18000')").run();
const noC = PT.ensureTrackNo('OP-CXL-1'), noL = PT.ensureTrackNo('OP-LIVE-1');
ok(/^DZ[A-Z0-9]{10}$/.test(noC) && noC !== noL, 'النقلة الملغاة ليها رقم تتبع زي أي نقلة', noC);
db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)').run('OP-CXL-1', 27.18, 31.18, 10, 0, Date.now() - 3 * 60000);

// ١) الرد مش ٤٠٤ ومعلّم «ملغاة»
const d = PT.payload(noC);
ok(!!d, 'الرقم الملغي… لأ، الملغاة — بيرد ببيانات مش ٤٠٤', String(d));
ok(d && d.cancelled === true, 'الرد معلّم cancelled=true', d && String(d.cancelled));
ok(d && String(d.status).trim() === 'ملغاة', 'الحالة ظاهرة «ملغاة»', d && d.status);
ok(d && d.stage === 'اتلغت', 'المرحلة «اتلغت» مش مرحلة رحلة شغالة', d && d.stage);
ok(d && /ملغاة|اتلغت/.test(String(d.cancelled_message || '')), 'فيه رسالة سبب مقروءة للعميل', d && d.cancelled_message);

// ٢) مفيش وصول متوقع ولا موقع ولا سواق لنقلة ملغاة
ok(d && d.eta_at === null && d.eta_minutes === null && d.remaining_km === null, 'مفيش وصول متوقع ولا مسافة متبقية', d && JSON.stringify({ eta_at: d.eta_at, km: d.remaining_km }));
ok(d && d.live === null && d.last_position === null && Array.isArray(d.path) && d.path.length === 0, 'مفيش موقع حالي ولا مسار');
ok(d && d.driver === null, 'مفيش بيانات سواق');
ok(d && Array.isArray(d.stages) && d.stages.every((s) => s.done === false && s.current === false), 'مفيش مرحلة معلّمة «تمت» على نقلة ملغاة');

// ٣) الـAPI بيرد ٢٠٠ (مش ٤٠٤) والصفحة بتفتح وبتقول «ملغاة»
const mk = (p, ip) => { let out = null, code = 200, head = {}, body = null; const res = { setHeader: (k, v) => { head[k] = v; }, writeHead: (c, h) => { code = c; head = Object.assign(head, h || {}); }, end: (b) => { body = b; } }; return { ctx: { req: { url: '/api/public/track/' + p }, res, p: ['public', 'track', p], method: 'GET', ip: ip || '1.1.1.1', send: (r, c, b) => { code = c; out = b; } }, get: () => ({ code, out, head, body }) }; };
(async () => {
  let x = mk(noC, '9.9.9.1'); await PT.apiRoute(x.ctx);
  ok(x.get().code === 200, 'الـAPI بيرد ٢٠٠ على نقلة ملغاة (مش ٤٠٤)', String(x.get().code));
  ok(x.get().out && x.get().out.cancelled === true, 'رد الـAPI فيه cancelled');
  const banned = ['price', 'client_price', 'supplier_price', 'total', 'amount', 'cost', 'margin', 'paid', 'due', 'vat', 'invoice', 'client_name', 'driver_name', 'driver_phone', 'plate', 'truck_plate'];
  const keys = Object.keys(x.get().out || {});
  ok(!keys.some((k) => banned.includes(k)), 'مفيش حقل مالي أو شخصي في رد النقلة الملغاة', keys.join(','));

  const pg = mk(noC, '6.6.6.1'); await PT.pageRoute({ req: {}, res: pg.ctx.res, p: ['t', noC], method: 'GET', ip: '6.6.6.1' });
  ok(pg.get().code === 200, 'صفحة /t/<رقم> بترد ٢٠٠ للنقلة الملغاة', String(pg.get().code));
  const html = String(pg.get().body || '');
  ok(/d\.cancelled/.test(html), 'الصفحة فيها فرع عرض «ملغاة»', html.slice(0, 60));
  ok(/ملغاة/.test(html), 'الصفحة بتكتب «ملغاة»');
  ok(/cancel/.test(html) && /fdecec/.test(html), 'فيها ستايل واضح للتنبيه');

  // ٤) النقلة الشغالة زي ما هي — مفيش كسر
  db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)').run('OP-LIVE-1', 27.9, 31.2, 10, 0, Date.now() - 2 * 60000);
  const dl = PT.payload(noL);
  ok(dl && !dl.cancelled, 'النقلة الشغالة مش معلّمة cancelled', dl && String(dl.cancelled));
  ok(dl && dl.live && dl.last_position && dl.path.length === 1, 'النقلة الشغالة لسه بتعرض موقعها ومسارها', dl && JSON.stringify(dl.live));
  ok(dl && dl.stage !== 'اتلغت', 'النقلة الشغالة مرحلتها مش «اتلغت»');
  const pg2 = mk(noL, '6.6.6.2'); await PT.pageRoute({ req: {}, res: pg2.ctx.res, p: ['t', noL], method: 'GET', ip: '6.6.6.2' });
  ok(pg2.get().code === 200, 'صفحة النقلة الشغالة ٢٠٠');
  const pg3 = mk('DZ0000000000', '6.6.6.3'); await PT.pageRoute({ req: {}, res: pg3.ctx.res, p: ['t', 'DZ0000000000'], method: 'GET', ip: '6.6.6.3' });
  ok(pg3.get().code === 404, 'رقم مش موجود لسه ٤٠٤', String(pg3.get().code));

  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
