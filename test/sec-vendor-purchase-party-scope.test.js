'use strict';
// ============================================================================
// SEC-VENDOR-PURCHASE-SCOPE (١ يناير ٢٠٢٧) — /api/vendor-admin/purchases
//   الفلتر على party لازم ييجي من الجلسة، ومفيش سقوط على ?party= لغير الموظفين.
//   مجهول ⇒ ٤٠١ · دور خارجي ⇒ ٤٠٣ · مزود أ ما يشوفش صفوف مزود ب · موظف ⇒ ٢٠٠ (كل الصفوف أو party المطلوب).
//   node test/sec-vendor-purchase-party-scope.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vpscope');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VP = require(path.join(ROOT, 'vendorpurchase'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (username, role, party) => {
  const { salt, hash } = D.hashPw(PW);
  const cols = new Set(D.db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  const row = { username, role, party: party || null, active: 1, name: username, salt, hash };
  const ks = Object.keys(row).filter((k) => cols.has(k));
  D.db.prepare('INSERT INTO users(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').run(...ks.map((k) => row[k]));
};
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const login = async (u) => cookieOf(await call('POST', '/api/login', { body: { username: u, password: PW } }));
const addRow = (code, party) => D.db.prepare("INSERT INTO vendor_purchase_requests(code,party,item,kind,truck,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)").run(code, party, 'بند ' + code, VP.KINDS[0], 'TR-X', VP.OPEN, D.now(), D.now());

(async () => {
  D.db.prepare('INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)').run('SP-A', 'مزود أ', 'مورد', 'نشط', 'معتمد');
  D.db.prepare('INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)').run('SP-B', 'مزود ب', 'مورد', 'نشط', 'معتمد');
  mkUser('spa', 'portal', 'SP-A'); mkUser('spb', 'portal', 'SP-B'); mkUser('cli', 'client', null); mkUser('ops1', 'operations', null);
  addRow('PR-A1', 'SP-A'); addRow('PR-B1', 'SP-B');

  // (١) الوحدة: العزل نفسه — مزود أ بياخد صفوفه هو مهما طلب
  const aOwn = VP.list({}, { role: 'portal', party: 'SP-A' });
  ok(aOwn.rows.length === 1 && aOwn.rows.every((r) => r.party === 'SP-A'), 'مزود أ: بيرجّع صفوفه بس', JSON.stringify(aOwn.rows.map((r) => r.party)));
  const aAskB = VP.list({ party: 'SP-B' }, { role: 'portal', party: 'SP-A' });
  ok(aAskB.rows.every((r) => r.party === 'SP-A'), 'مزود أ + ?party=SP-B: برضه صفوفه هو بس');
  let threw = null; try { VP.list({ party: 'SP-A' }, null); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'مجهول على مستوى الدالة: ٤٠٣ مش سقوط على ?party=', threw && threw.status);
  threw = null; try { VP.report({}, null); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'تقرير الشراء لمجهول: ٤٠٣', threw && threw.status);

  // (٢) HTTP: نفس القاعدة من الشبكة
  const rAnon = await call('GET', '/api/vendor-admin/purchases?party=SP-A', {});
  ok(rAnon.status === 401 || rAnon.status === 403, 'مجهول على المسار: ٤٠١/٤٠٣ (مش ٢٠٠)', rAnon.status);
  ok(!/PR-A1/.test(String(rAnon.body || '')), 'مجهول: مفيش أي صف طلبات في الرد');
  const cCli = await login('cli');
  const rCli = await call('GET', '/api/vendor-admin/purchases?party=SP-A', { cookie: cCli });
  ok(rCli.status === 403, 'دور خارجي (عميل) + ?party=SP-A: ٤٠٣', rCli.status);
  ok(!/PR-A1/.test(String(rCli.body || '')), 'دور خارجي: مفيش صف طلبات في الرد');
  const cOps = await login('ops1');
  const rOps = await call('GET', '/api/vendor-admin/purchases?party=SP-A', { cookie: cOps });
  ok(rOps.status === 200 && /PR-A1/.test(String(rOps.body || '')) && !/PR-B1/.test(String(rOps.body || '')), 'موظف + ?party=SP-A: ٢٠٠ بصفوف SP-A بس', rOps.status);
  const rOpsB = await call('GET', '/api/vendor-admin/purchases?party=SP-B', { cookie: cOps });
  ok(rOpsB.status === 200 && /PR-B1/.test(String(rOpsB.body || '')), 'موظف + ?party=SP-B: ٢٠٠ بصفوف SP-B', rOpsB.status);

  console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ crash — ' + (e && e.stack)); process.exit(1); });
