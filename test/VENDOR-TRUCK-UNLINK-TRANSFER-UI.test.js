'use strict';
// ============================================================================
// P40 · VENDOR-TRUCK-UNLINK-TRANSFER-UI (+ LINK-HISTORY) — شاشة ربط العربية ونقلها
// سلوكي: النقل بلا سبب مرفوض · النقل بيغيّر المزود وبيسجل حركة · فك الربط بيسجل · الموظف بس.
//   node test/VENDOR-TRUCK-UNLINK-TRANSFER-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vtrkui');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
require(path.join(ROOT, 'vendortrucklinks.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
mkUser('ops1500', 'operations');
mkUser('01001119931', 'portal', 'SP-T1');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-T1','مزود أول','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-T2','مزود تاني','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status,supplier) VALUES('TR-T1','ط ت 1','نشط','SP-T1')").run();
// ربط نشط مبدئي مسجّل في التاريخ (زي ما بيحصل من شاشة الربط نفسها)
D.db.prepare("INSERT INTO vendor_truck_links(truck,supplier,status,from_at,by_user,reason,created_at,updated_at) VALUES('TR-T1','SP-T1','نشط','2026-12-01T08:00:00Z','seed','ربط أولي','2026-12-01T08:00:00Z','2026-12-01T08:00:00Z')").run();

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'trucks.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'trucks.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/trucks.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(30);
  return { doc: dom.window.document, ck, login: lg.status };
}
const supplierOf = () => D.db.prepare("SELECT supplier FROM trucks WHERE code='TR-T1'").get().supplier;

server.listen(0, '127.0.0.1', async () => {
  try {
    const A = await open('ops1500');
    ok(A.login === 200 && A.ck, '١) دخول التشغيل بجلسة حقيقية', A.login);

    A.doc.getElementById('truck').value = 'TR-T1';
    A.doc.getElementById('load').click();
    await wait(130);
    ok(/SP-T1/.test(A.doc.getElementById('list').textContent), '٢) الشاشة بتعرض المزود الحالي والتاريخ', A.doc.getElementById('list').textContent.slice(0, 60));

    // ٣) نقل بلا سبب
    A.doc.getElementById('supplier').value = 'SP-T2';
    A.doc.getElementById('link').click();
    await wait(120);
    ok(supplierOf() === 'SP-T1' && /٥ حروف/.test(A.doc.getElementById('msg').textContent), '٣) نقل بلا سبب مرفوض والمزود ما اتغيرش', supplierOf());

    // ٤) نقل بسبب
    A.doc.getElementById('reason').value = 'نقل ملكية العربية';
    A.doc.getElementById('link').click();
    await wait(200);
    ok(supplierOf() === 'SP-T2', '٤) النقل بسبب ⇒ المزود بقى SP-T2', supplierOf());
    const hist = D.db.prepare("SELECT supplier,status,reason FROM vendor_truck_links WHERE truck='TR-T1' ORDER BY id DESC LIMIT 1").get();
    ok(hist && hist.supplier === 'SP-T2' && /نقل ملكية/.test(String(hist.reason || '')), '٥) والحركة اتسجلت بالسبب', JSON.stringify(hist));

    // ٦) فك الربط بلا سبب مرفوض، وبسبب بيمشي
    A.doc.getElementById('reason').value = '';
    A.doc.getElementById('unlink').click();
    await wait(120);
    ok(supplierOf() === 'SP-T2', '٦) فك الربط بلا سبب مرفوض', supplierOf());
    A.doc.getElementById('reason').value = 'العربية خرجت من الخدمة';
    A.doc.getElementById('unlink').click();
    await wait(200);
    ok(!supplierOf(), '٧) فك الربط بسبب ⇒ العربية بقت بدون مزود', String(supplierOf()));

    // ٨) التاريخ بيعرض الحركتين
    A.doc.getElementById('load').click();
    await wait(150);
    const rows = Array.from(A.doc.querySelectorAll('[data-hist]'));
    ok(rows.length >= 2, '٨) الشاشة بتعرض تاريخ الحركتين', rows.length);

    // ٩) المزود مابيدخلش
    const V = await open('01001119931');
    const vTry = await call('POST', '/api/vendor-admin/trucks/TR-T1/link', { cookie: V.ck, body: { supplier: 'SP-T1', reason: 'مزود بيربط عربية' } });
    ok(vTry.status === 403, '٩) المزود مايربطش عربيات (٤٠٣)', vTry.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-TRUCK-UNLINK-TRANSFER-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
