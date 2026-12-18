'use strict';
// test/public-track.test.cjs — التتبع العام برقم الشحنة (DZ + ١٠) من غير تسجيل دخول.
const fs = require('node:fs');
const DIR = require('node:path').join(require('node:os').homedir(), '.dz-test-pubtrack');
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
for (const c of ['to_place','from_place','is_test','client_price','supplier_price']) { try { db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' TEXT'); } catch (e) {} }
db.prepare("INSERT INTO operations(code,status,approval,from_place,to_place,client_price,supplier_price) VALUES('OP-2026-0341','في الطريق','معتمد','القاهرة','أسيوط','25000','18000')").run();
const no = PT.ensureTrackNo('OP-2026-0341');
ok(/^DZ[A-Z0-9]{10}$/.test(no), 'رقم التتبع شكله DZ + ١٠', String(no));
ok(PT.ensureTrackNo('OP-2026-0341') === no, 'الرقم ثابت للنقلة');
ok(PT.newTrackNo() !== PT.newTrackNo(), 'الأرقام عشوائية مختلفة');
db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)').run('OP-2026-0341', 27.18, 31.18, 10, 0, Date.now() - 5 * 60000);
const d = PT.payload(no);
ok(!!d && d.track_no === no, 'الرقم الصح بيرجع البيانات', JSON.stringify(d).slice(0, 120));
ok(d && d.status === 'في الطريق' && !!d.stage, 'الحالة والمرحلة موجودين', d && d.stage);
ok(d && d.last_position && d.last_position.minutes_ago === 5, 'آخر موقع ظاهر بالدقايق');
const keys = Object.keys(d || {});
const banned = ['price','client_price','supplier_price','total','amount','cost','margin','paid','due','vat','invoice','client_name','driver_name','driver_phone','plate'];
ok(!keys.some((k) => banned.includes(k)), 'مفيش أي حقل مالي أو شخصي في الرد', keys.join(','));
ok(PT.payload('DZ0000000000') === null, 'رقم مش موجود → مفيش بيانات');
ok(PT.payload('OP-2026-0341') === null, 'كود النقلة الداخلي ما بيفتحش التتبع');
(async () => {
  const mk = (p, ip) => { let out = null, code = 200, head = {}; const res = { setHeader: (k, v) => { head[k] = v; }, writeHead: (c, h) => { code = c; head = Object.assign(head, h || {}); }, end: () => {} }; return { ctx: { req: { url: '/api/public/track/' + p }, res, p: ['public','track',p], method: 'GET', ip: ip || '1.1.1.1', send: (r, c, b) => { code = c; out = b; } }, get: () => ({ code, out, head }) }; };
  let x = mk(no, '9.9.9.9'); await PT.apiRoute(x.ctx);
  ok(x.get().code === 200 && x.get().out.track_no === no, 'المسار العام بيرد ٢٠٠');
  ok(String(x.get().head['X-Robots-Tag'] || '').includes('noindex'), 'noindex موجود');
  x = mk('DZ0000000000', '9.9.9.8'); await PT.apiRoute(x.ctx);
  ok(x.get().code === 404, 'رقم غلط → 404', String(x.get().code));
  let last = 0; for (let i = 0; i < 31; i++) { const y = mk(no, '7.7.7.7'); await PT.apiRoute(y.ctx); last = y.get().code; }
  ok(last === 429, 'أكتر من ٣٠ طلب/دقيقة → 429', String(last));
  const pg = mk(no, '6.6.6.6'); await PT.pageRoute({ req: {}, res: pg.ctx.res, p: ['t', no], method: 'GET', ip: '6.6.6.6' });
  ok(pg.get().code === 200 && String(pg.get().head['X-Robots-Tag']).includes('noindex'), 'صفحة /t/<رقم> بتفتح من غير حساب و noindex');
  try { db.prepare("UPDATE operations SET is_test='1' WHERE code='OP-2026-0341'").run(); } catch (e) { db.exec("ALTER TABLE operations ADD COLUMN is_test TEXT"); db.prepare("UPDATE operations SET is_test='1' WHERE code='OP-2026-0341'").run(); }
  ok(!!PT.payload(no), 'النقلة التجريبية (is_test) بتتتبع عادي — العلامة بتشيلها من التقارير بس');
  const tj = fs.readFileSync(require('node:path').join(__dirname, '..', 'track.js'), 'utf8');
  ok(/track_no:\s*require\('\.\/pubtrack'\)\.ensureTrackNo\(o\.code\)/.test(tj), 'صفحة السواق بترجع رقم التتبع');
  const dj = fs.readFileSync(require('node:path').join(__dirname, '..', 'public', 'drive.js'), 'utf8');
  ok(/id = 'tno'/.test(dj) && /كود داخلي: /.test(dj), 'شاشة السواق بتعرض رقم التتبع كبير والكود الداخلي صغير تحته');
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
