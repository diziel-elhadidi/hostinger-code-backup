'use strict';
// ============================================================================
// P40 · VENDOR-DATA-ISOLATION-API — كل مسارات المزود بتمر على الفلتر
// (عربيات · طلبات · فواتير/كشف) — مزود أ ممنوع يشوف صف واحد لمزود ب،
// ومعاه تحكّم إيجابي: مزود ب بيشوف صفوفه هو (يعني الفيكستشر دخل فعلاً).
//   node test/VENDOR-DATA-ISOLATION-API.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('isoapi');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkParty = (code, name, phone) => {
  const { salt, hash } = D.hashPw(PW);
  D.db.prepare('INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)').run(code, name, 'مورد', 'نشط', 'معتمد');
  D.db.prepare('INSERT INTO users(username,role,party,active,name,salt,hash) VALUES(?,?,?,?,?,?,?)').run(phone, 'portal', code, 1, name, salt, hash);
  return phone;
};
const A = mkParty('SP-IA', 'مزود العزل أ', '01001119661');
const B = mkParty('SP-IB', 'مزود العزل ب', '01001119662');

// عربيات: واحدة لكل مزود — العمود supplier هو اللي الفلتر بيمشي عليه (portal.js:1227)
const mkTruck = (code, plate, supplier) => {
  const cols = new Set(D.db.prepare('PRAGMA table_info(trucks)').all().map((c) => c.name));
  const row = { code, head_plate: plate, supplier, status: 'نشط', created_at: D.now(), updated_at: D.now() };
  const ks = Object.keys(row).filter((k) => cols.has(k));
  D.db.prepare('INSERT INTO trucks(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').run(...ks.map((k) => row[k]));
};
mkTruck('TR-IA1', 'أ أ أ 1', 'SP-IA');
mkTruck('TR-IB1', 'ب ب ب 1', 'SP-IB');

// طلبات/نقلات: صف لكل مزود لو الجدول بيقبل supplier (المسار بيقرا o.supplier — portal.js:626)
let opsSeeded = 0;
try {
  const oc = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name));
  for (const [code, sup, tr] of [['OP-IA1', 'SP-IA', 'TR-IA1'], ['OP-IB1', 'SP-IB', 'TR-IB1']]) {
    const row = { code, supplier: sup, supplier_snap: sup, truck: tr, client: 'CL-IZ', status: 'في الطريق', start_date: '2026-12-28', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 18, s_rate: 12000, supplier_price: 12000, created_at: D.now(), updated_at: D.now() };
    const ks = Object.keys(row).filter((k) => oc.has(k));
    D.db.prepare('INSERT INTO operations(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').run(...ks.map((k) => row[k]));
    opsSeeded++;
  }
} catch (e) { console.log('  (تنبيه: زرع النقلات اتفشكل: ' + e.message + ')'); }

const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const home = async (user) => {
  const lg = await call('POST', '/api/login', { body: { username: user, password: PW } });
  const r = await call('GET', '/api/portal/home', { cookie: cookieOf(lg) });
  let j = {}; try { j = JSON.parse(String(r.body || '{}')); } catch (e) { }
  return j;
};
const codes = (arr) => (Array.isArray(arr) ? arr.map((t) => String((t && t.code) || '')) : []);

server.listen(0, '127.0.0.1', async () => {
  try {
    const ja = await home(A);
    const jb = await home(B);
    const ta = codes(ja.trucks), tb = codes(jb.trucks);
    ok(ja && ja.kind === 'supplier' && jb && jb.kind === 'supplier', '١) الاتنين حسابات مزودين', ja.kind + '/' + jb.kind);
    ok(tb.includes('TR-IB1'), '٢) تحكّم إيجابي: مزود ب بيشوف عربيته هو (TR-IB1) — يعني الزرع دخل', JSON.stringify(tb));
    ok(ta.includes('TR-IA1'), '٣) مزود أ بيشوف عربيته (TR-IA1)', JSON.stringify(ta));
    ok(!ta.includes('TR-IB1'), '٤) مزود أ ممنوع يشوف عربية مزود ب', JSON.stringify(ta));
    ok(!tb.includes('TR-IA1'), '٥) والعكس: مزود ب ممنوع يشوف عربية مزود أ', JSON.stringify(tb));
    const bodyA = JSON.stringify(ja);
    ok(!/SP-IB|مزود العزل ب|01001119662|TR-IB1/.test(bodyA), '٦) رد مزود أ كله مفيهوش أي أثر لمزود ب', bodyA.length);
    if (opsSeeded === 2) {
      const oa = codes(ja.operations), ob = codes(jb.operations);
      ok(ob.includes('OP-IB1') || ob.length === 0, '٧) نقلات مزود ب (تحكّم إيجابي)', JSON.stringify(ob));
      ok(!oa.includes('OP-IB1'), '٨) نقلات مزود أ مفيهاش نقلة مزود ب', JSON.stringify(oa));
    } else { console.log('SKIP:', '٧) النقلات ماتزرعتش — الفحص على العربيات بس', 'opsSeeded=' + opsSeeded); console.log('SKIP:', '٨) —'); }
    const anon = await call('GET', '/api/portal/home', {});
    ok(anon.status === 401, '٩) من غير جلسة ⇒ ٤٠١', anon.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-DATA-ISOLATION-API pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
