'use strict';
// ============================================================================
// VENDOR-PURCHASE-SELF (١ يناير ٢٠٢٧) — طلبات الشراء من مساحة المزود
//   العيب: /api/vendor-admin/* مقفول على دور البوابة (server.js:2981)، فالمزود ما كانش
//   يقدر يقرا طلباته ولا يقرر فيها أصلًا (كود العزل في vendorpurchase.js كان ميت).
//   المسار الجديد: GET /api/portal/vendor/purchases · POST /api/portal/vendor/purchases/decide
//   الطرف من الجلسة، ومفيش party من العميل.
//   node test/vendor-portal-purchases.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vppur');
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
const J = (r) => { try { return JSON.parse(String(r.body || '{}')); } catch (e) { return {}; } };

(async () => {
  D.db.prepare('INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)').run('SP-A', 'مزود أ', 'مورد', 'نشط', 'معتمد');
  D.db.prepare('INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)').run('SP-B', 'مزود ب', 'مورد', 'نشط', 'معتمد');
  mkUser('spa', 'portal', 'SP-A'); mkUser('spb', 'portal', 'SP-B');
  const cols = new Set(D.db.prepare('PRAGMA table_info(trucks)').all().map((c) => c.name));
  const tr = { code: 'TR-V1', head_plate: 'م ن ل 1', status: 'نشط', created_at: D.now(), updated_at: D.now() };
  const ks = Object.keys(tr).filter((k) => cols.has(k));
  D.db.prepare('INSERT INTO trucks(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').run(...ks.map((k) => tr[k]));
  const add = (code, party) => Number(D.db.prepare("INSERT INTO vendor_purchase_requests(code,party,item,kind,truck,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)").run(code, party, 'بند ' + code, VP.KINDS[0], 'TR-V1', VP.OPEN, D.now(), D.now()).lastInsertRowid);
  const idA = add('PR-VA', 'SP-A'); const idB = add('PR-VB', 'SP-B');

  const rAnon = await call('GET', '/api/portal/vendor/purchases', {});
  ok(rAnon.status === 401, 'مجهول: ٤٠١', rAnon.status);
  ok(!/PR-VA|PR-VB/.test(String(rAnon.body || '')), 'مجهول: مفيش أي طلب في الرد');

  const cA = await login('spa'); const cB = await login('spb');
  const rA = await call('GET', '/api/portal/vendor/purchases', { cookie: cA });
  const jA = J(rA);
  ok(rA.status === 200, 'مزود أ: ٢٠٠', rA.status);
  ok(Array.isArray(jA.rows) && jA.rows.length === 1 && jA.rows.every((x) => x.party === 'SP-A'), 'مزود أ: صفوفه بس', JSON.stringify((jA.rows || []).map((x) => x.party)));
  ok(!/PR-VB/.test(String(rA.body || '')), 'مزود أ: مفيش أي صف لمزود ب');
  const rAaskB = await call('GET', '/api/portal/vendor/purchases?party=SP-B', { cookie: cA });
  ok(rAaskB.status === 200 && !/PR-VB/.test(String(rAaskB.body || '')), 'مزود أ + ?party=SP-B: بيتجاهل الطلب ويرجّع صفوفه', rAaskB.status);

  const rB = await call('GET', '/api/portal/vendor/purchases', { cookie: cB });
  ok(rB.status === 200 && /PR-VB/.test(String(rB.body || '')) && !/PR-VA/.test(String(rB.body || '')), 'مزود ب: صفوفه بس', rB.status);

  const rBdecide = await call('POST', '/api/portal/vendor/purchases/decide', { cookie: cB, body: { id: idA, ok: true, price: 500 } });
  ok(rBdecide.status === 403, 'مزود ب بيقرر على طلب مزود أ: ٤٠٣', rBdecide.status);
  const stillOpen = D.db.prepare('SELECT status FROM vendor_purchase_requests WHERE id=?').get(idA);
  ok(stillOpen.status === VP.OPEN, 'طلب مزود أ لسه مفتوح بعد محاولة مزود ب', stillOpen.status);

  const rAdecide = await call('POST', '/api/portal/vendor/purchases/decide', { cookie: cA, body: { id: idA, ok: true, price: 500 } });
  const jAd = J(rAdecide);
  ok(rAdecide.status === 200 && jAd.status === VP.OK && Number(jAd.price) === 500, 'مزود أ بيقرر على طلبه: ٢٠٠ + مقبول بسعره', rAdecide.status + ' ' + JSON.stringify(jAd));

  console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ crash — ' + (e && e.stack)); process.exit(1); });
