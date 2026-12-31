'use strict';
// ============================================================================
// P40 · VENDOR-PRICE-BY-REGION-CUSTOMER-UI — شاشة السعر حسب المنطقة والعميل (فلوس)
// سلوكي على الأرقام: عميل ٤٠٠ يتقدّم على منطقة ٤٥٠ يتقدّم على افتراضي ٥٠٠.
//   node test/VENDOR-PRICE-BY-REGION-CUSTOMER-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vprice');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VP = require(path.join(ROOT, 'vendorprice.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
mkUser('ops1506', 'operations');
mkUser('01001119981', 'portal', 'SP-P1');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-P1','مزود أسعار','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CD-P1','عميل أسعار','عميل مباشر','نشط','معتمد')").run();
const U = { username: 'seed', role: 'admin' };
VP.setRule({ party: 'SP-P1', item: 'رمل', scope_type: 'default', price: 500 }, U);
VP.setRule({ party: 'SP-P1', item: 'رمل', scope_type: 'region', scope_value: 'الجيزة', price: 450 }, U);
VP.setRule({ party: 'SP-P1', item: 'رمل', scope_type: 'customer', scope_value: 'CD-P1', price: 400 }, U);

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'prices.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'prices.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/prices.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(30);
  return { doc: dom.window.document, ck, login: lg.status };
}
const priceOf = (doc) => { const r = doc.querySelector('[data-price]'); return r ? r.getAttribute('data-price') : null; };

server.listen(0, '127.0.0.1', async () => {
  try {
    const A = await open('ops1506');
    ok(A.login === 200 && A.ck, '١) دخول الموظف بجلسة حقيقية', A.login);

    // ٢) عميل + منطقة ⇒ سعر العميل ٤٠٠
    A.doc.getElementById('party').value = 'SP-P1';
    A.doc.getElementById('item').value = 'رمل';
    A.doc.getElementById('customer').value = 'CD-P1';
    A.doc.getElementById('region').value = 'الجيزة';
    A.doc.getElementById('resolve').click();
    await wait(200);
    ok(priceOf(A.doc) === '400', '٢) عميل ٤٠٠ يتقدّم على المنطقة ٤٥٠ والافتراضي ٥٠٠', String(priceOf(A.doc)));

    // ٣) منطقة بس ⇒ ٤٥٠
    A.doc.getElementById('customer').value = '';
    A.doc.getElementById('resolve').click();
    await wait(200);
    ok(priceOf(A.doc) === '450', '٣) منطقة بس ⇒ ٤٥٠', String(priceOf(A.doc)));

    // ٤) لا عميل ولا منطقة ⇒ الافتراضي ٥٠٠
    A.doc.getElementById('region').value = '';
    A.doc.getElementById('resolve').click();
    await wait(200);
    ok(priceOf(A.doc) === '500', '٤) من غير تخصيص ⇒ الافتراضي ٥٠٠', String(priceOf(A.doc)));

    // ٥) بند مش موجود ⇒ مفيش سعر (مش رقم مخترع)
    A.doc.getElementById('item').value = 'بند-مش-موجود';
    A.doc.getElementById('resolve').click();
    await wait(200);
    ok(priceOf(A.doc) === '' || priceOf(A.doc) === null, '٥) بند من غير قاعدة ⇒ «مفيش قاعدة» مش سعر وهمي', String(priceOf(A.doc)));

    // ٦) حفظ قاعدة جديدة من الشاشة
    A.doc.getElementById('item').value = 'رمل';
    A.doc.getElementById('scope').value = 'region';
    A.doc.getElementById('scopeValue').value = 'الإسكندرية';
    A.doc.getElementById('price').value = '470';
    A.doc.getElementById('save').click();
    await wait(250);
    const r = VP.resolve('SP-P1', 'رمل', { region: 'الإسكندرية' });
    ok(Number(r.price) === 470, '٦) القاعدة الجديدة بقت بتحكم في الإسكندرية (٤٧٠)', JSON.stringify(r && r.price));

    // ٧) المزود مايشوفش قوايم الأسعار
    const V = await open('01001119981');
    const vTry = await call('GET', '/api/vendor-admin/prices?party=SP-P1', { cookie: V.ck });
    ok(vTry.status === 403, '٧) المزود ٤٠٣ على قوايم الأسعار', vTry.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-PRICE-BY-REGION-CUSTOMER-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
