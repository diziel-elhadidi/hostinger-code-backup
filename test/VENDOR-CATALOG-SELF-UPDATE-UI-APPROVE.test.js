'use strict';
// ============================================================================
// P40 · VENDOR-CATALOG-SELF-UPDATE-UI-APPROVE — شاشة تدقيق تغييرات الأسعار
// سلوكي: الاعتماد بيمشي السعر الجديد · الرفض بيرجّع القديم · المزود مايدخلش · السبب إلزامي على الرفض.
//   node test/VENDOR-CATALOG-SELF-UPDATE-UI-APPROVE.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vctapp');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VC = require(path.join(ROOT, 'vendorcatalog.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
mkUser('ops1505', 'operations');
mkUser('01001119971', 'portal', 'SP-K3');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-K3','مزود تدقيق','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO vendor_catalog(party,item,price,new_price,stock,unit,status,updated_at,created_at) VALUES('SP-K3','رمل','500',560,100,'متر','بانتظار التدقيق','2026-12-28T09:00:00Z','2026-12-20T09:00:00Z')").run();
D.db.prepare("INSERT INTO vendor_catalog(party,item,price,new_price,stock,unit,status,updated_at,created_at) VALUES('SP-K3','زلط','700',650,50,'متر','بانتظار التدقيق','2026-12-28T09:00:00Z','2026-12-20T09:00:00Z')").run();

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'catalog-approve.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'catalog-approve.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u, promptAnswer) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/catalog-approve.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.prompt = () => promptAnswer == null ? null : promptAnswer;
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(150);
  return { doc: dom.window.document, ck, login: lg.status, win: dom.window };
}
const rowOf = (doc, key) => Array.from(doc.querySelectorAll('[data-pending]')).find((r) => r.getAttribute('data-pending') === key);
const catRow = (item) => D.db.prepare("SELECT price,new_price,status FROM vendor_catalog WHERE party='SP-K3' AND item=?").get(item);

server.listen(0, '127.0.0.1', async () => {
  try {
    const A = await open('ops1505');
    ok(A.login === 200 && A.ck, '١) دخول الموظف بجلسة حقيقية', A.login);
    ok(Array.from(A.doc.querySelectorAll('[data-pending]')).length === 2, '٢) الشاشة عرضت التغييرين المستنيين', A.doc.querySelectorAll('[data-pending]').length);

    // ٣) اعتماد «رمل» ⇒ السعر بقى ٥٦٠
    rowOf(A.doc, 'SP-K3|رمل').querySelector('[data-act="approve"]').click();
    await wait(300);
    const r1 = catRow('رمل');
    ok(Number(r1.price) === 560 && r1.status === 'معتمد', '٣) الاعتماد مشّى السعر الجديد (٥٦٠) والبند «معتمد»', JSON.stringify(r1));

    // ٤) رفض «زلط» بلا سبب ⇒ مفيش تغيير
    const B = await open('ops1505', null);
    const r2row = rowOf(B.doc, 'SP-K3|زلط');
    r2row.querySelector('[data-act="reject"]').click();
    await wait(200);
    const r2 = catRow('زلط');
    ok(Number(r2.price) === 700 && r2.status === 'بانتظار التدقيق', '٤) رفض بلا سبب مرفوض والسعر فضل ٧٠٠', JSON.stringify(r2));

    // ٥) رفض بسبب ⇒ السعر القديم بيفضل
    const C = await open('ops1505', 'السعر أعلى من السوق');
    rowOf(C.doc, 'SP-K3|زلط').querySelector('[data-act="reject"]').click();
    await wait(300);
    const r3 = catRow('زلط');
    ok(Number(r3.price) === 700 && r3.status !== 'بانتظار التدقيق', '٥) الرفض بسبب ⇒ السعر القديم فضل ٧٠٠ والحالة اتغيرت', JSON.stringify(r3));

    // ٦) المزود مايدخلش شاشة التدقيق
    const V = await open('01001119971');
    const vTry = await call('POST', '/api/vendor-admin/catalog/approve', { cookie: V.ck, body: { party: 'SP-K3', item: 'رمل', ok: true } });
    ok(vTry.status === 403, '٦) المزود مايعتمدش سعره بنفسه (٤٠٣)', vTry.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-CATALOG-SELF-UPDATE-UI-APPROVE pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
