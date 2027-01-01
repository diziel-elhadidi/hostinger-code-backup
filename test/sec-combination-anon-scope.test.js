'use strict';
// ============================================================================
// SEC-COMBINATION-ANON (١ يناير ٢٠٢٧) — GET /api/links/combination
//   كان الشرط `dc && ...` بيتجاهل المجهول، فأي حد يعرف كود رحلة بياخد التشكيلة كاملة.
//   الجديد: مجهول ⇒ ٤٠١ · غريب ⇒ ٤٠٣ · سواق الرحلة نفسها ⇒ ٢٠٠ · ستاف ⇒ ٢٠٠.
//   node test/sec-combination-anon-scope.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('cmbscope');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (username, role) => {
  const { salt, hash } = D.hashPw(PW);
  const cols = new Set(D.db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  const row = { username, role, party: null, active: 1, name: username, salt, hash };
  const ks = Object.keys(row).filter((k) => cols.has(k));
  const info = D.db.prepare('INSERT INTO users(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').run(...ks.map((k) => row[k]));
  return Number(info.lastInsertRowid);
};
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const login = async (u) => cookieOf(await call('POST', '/api/login', { body: { username: u, password: PW } }));

(async () => {
  const ins = (tbl, row) => { const cols = new Set(D.db.prepare('PRAGMA table_info(' + tbl + ')').all().map((c) => c.name)); const ks = Object.keys(row).filter((k) => cols.has(k)); D.db.prepare('INSERT INTO ' + tbl + '(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').run(...ks.map((k) => row[k])); };
  ins('trucks', { code: 'TR-C1', head_plate: 'س ص ع 1', status: 'نشط', created_at: D.now(), updated_at: D.now() });
  ins('operations', { code: 'OP-C1', truck: 'TR-C1', driver: 'DR-C1', client: 'CL-C1', status: 'في الطريق', start_date: '2026-12-30', from_place: 'القاهرة', to_place: 'أسيوط', created_at: D.now(), updated_at: D.now() });
  mkUser('drvc1', 'driver'); mkUser('drvother', 'driver'); mkUser('ops1', 'operations');
  // ربط السواق drvc1 بالرحلة: drivers.user_id هو اللي driverCodeOf بيقراه
  const drvId = Number(D.db.prepare('SELECT id FROM users WHERE username=?').get('drvc1').id);
  const drvId2 = Number(D.db.prepare('SELECT id FROM users WHERE username=?').get('drvother').id);
  ins('drivers', { code: 'DR-C1', name: 'سواق الرحلة', user_id: drvId, active: 1, created_at: D.now(), updated_at: D.now() });
  ins('drivers', { code: 'DR-C2', name: 'سواق تاني', user_id: drvId2, active: 1, created_at: D.now(), updated_at: D.now() });
  require(path.join(ROOT, 'combination')).ensure();
  D.db.prepare("INSERT INTO trip_combination(trip,tractor,trailer,attached_at,attached_by,created_at,created_by) VALUES('OP-C1','TR-C1','TL-C-SECRET',?, 'ops1', ?, 'ops1')").run(D.now(), D.now());

  const url = '/api/links/combination?trip=OP-C1';
  const rAnon = await call('GET', url, {});
  ok(rAnon.status === 401, 'مجهول: ٤٠١ (مش ٢٠٠)', rAnon.status);
  ok(!/TL-C-SECRET/.test(String(rAnon.body || '')), 'مجهول: مفيش أي تشكيلة في الرد');
  // جلسة السواق مش بتتحل على مسار الداشبورد من غير area (getUser(req)) — فبنختبر فرع «صاحب الرحلة»
  // على مستوى الراوتر نفسه، بنفس الـctx اللي server.js بيبعته.
  const CMB = require(path.join(ROOT, 'combination'));
  const hit = async (user) => {
    const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { if (b) this.body += String(b); } };
    try {
      await CMB.route({ req: { url }, res, p: ['links', 'combination'], method: 'GET', u: user, ip: '10.0.0.1', readBody: async () => ({}), send: (r, st, body) => { r.status = st; r.body = JSON.stringify(body); } });
    } catch (e) { res.status = (e && e.status) || 500; res.body = String((e && e.message) || e); }
    return res;
  };
  const rOther = await hit({ id: drvId2, role: 'driver', username: 'drvother' });
  ok(rOther.status === 403, 'سواق رحلة تانية: ٤٠٣', rOther.status);
  ok(!/TL-C-SECRET/.test(String(rOther.body || '')), 'سواق تانية: مفيش تشكيلة في الرد');
  const rDrv = await hit({ id: drvId, role: 'driver', username: 'drvc1' });
  ok(rDrv.status === 200 && /TL-C-SECRET/.test(String(rDrv.body || '')), 'سواق الرحلة نفسها: ٢٠٠ بالتشكيلة', rDrv.status);
  const cOps = await login('ops1');
  const rOps = await call('GET', url, { cookie: cOps });
  ok(rOps.status === 200 && /TL-C-SECRET/.test(String(rOps.body || '')), 'ستاف (operations): ٢٠٠ بالتشكيلة', rOps.status);

  console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ crash — ' + (e && e.stack)); process.exit(1); });
