'use strict';
// ============================================================================
// SEC-AGREEMENT-STATUS-SCOPE (١ يناير ٢٠٢٧) — GET /api/agreements/status/:ref
//   كان بيرجّع مين وافق وامتى لأي حد يعرف الـref. الجديد: جلسة إلزامية،
//   والتفاصيل لصاحب الموافقة أو للستاف بس. مجهول ⇒ ٤٠١ · غريب ⇒ ٤٠٣ · صاحبها ⇒ ٢٠٠.
//   node test/sec-agreement-status-scope.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('agrscope');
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
  const ownerId = mkUser('agrowner', 'client');
  mkUser('agrstranger', 'client');
  mkUser('ops1', 'operations');
  D.db.prepare("INSERT INTO agreement_approvals(ref,user_id,username,approved_at,ip,channel) VALUES('AGR-SEC-1',?,'agrowner','2026-12-30T10:00:00Z','1.2.3.4','email')").run(ownerId);
  const url = '/api/agreements/status/AGR-SEC-1';

  const rAnon = await call('GET', url, {});
  ok(rAnon.status === 401, 'مجهول: ٤٠١ (مش ٢٠٠)', rAnon.status);
  ok(!/agrowner|approved_at|2026-12-30/.test(String(rAnon.body || '')), 'مجهول: مفيش مين وافق ولا وقت');
  const cStr = await login('agrstranger');
  const rStr = await call('GET', url, { cookie: cStr });
  ok(rStr.status === 403, 'حساب تاني: ٤٠٣', rStr.status);
  ok(!/agrowner|2026-12-30/.test(String(rStr.body || '')), 'حساب تاني: مفيش تفاصيل الموافقة');
  const cOwn = await login('agrowner');
  const rOwn = await call('GET', url, { cookie: cOwn });
  ok(rOwn.status === 200 && /agrowner/.test(String(rOwn.body || '')) && /2026-12-30/.test(String(rOwn.body || '')), 'صاحب الموافقة: ٢٠٠ بالتفاصيل', rOwn.status);
  const cOps = await login('ops1');
  const rOps = await call('GET', url, { cookie: cOps });
  ok(rOps.status === 200 && /agrowner/.test(String(rOps.body || '')), 'ستاف: ٢٠٠ بالتفاصيل', rOps.status);
  // اتفاق لسه مش متوافق عليه: approved=false من غير أي بيانات
  const rNone = await call('GET', '/api/agreements/status/AGR-NOT-YET', { cookie: cStr });
  ok(rNone.status === 200 && /"approved":false/.test(String(rNone.body || '')), 'اتفاق مش متوافق عليه: approved=false (٢٠٠)', rNone.status);

  console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ crash — ' + (e && e.stack)); process.exit(1); });
