'use strict';
// ============================================================================
// P40 · VENDOR-CREDIT-LIMIT-UI — شاشة سقف الائتمان (فلوس)
// سلوكي على المبالغ: سقف ١٠٠٠ · مستخدم ٩٠٠ ⇒ «قرب السقف» · مستخدم ١٢٠٠ ⇒ «فوق السقف» · بلا سقف ⇒ «بدون سقف».
//   node test/VENDOR-CREDIT-LIMIT-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vcred');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VC = require(path.join(ROOT, 'vendorcredit.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
mkUser('adm1502', 'admin');
mkUser('ops1502', 'operations');
mkUser('01001119941', 'portal', 'SP-C1');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-C1','مزود ائتمان','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-C2','مزود تاني','مورد','نشط','معتمد')").run();

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'credit.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'credit.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/credit.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(30);
  return { doc: dom.window.document, ck, login: lg.status };
}
const stateOf = (doc) => { const r = doc.querySelector('[data-credit]'); return r ? r.getAttribute('data-credit') : null; };

server.listen(0, '127.0.0.1', async () => {
  try {
    const A = await open('adm1502');
    ok(A.login === 200 && A.ck, '١) دخول الإدارة بجلسة حقيقية', A.login);

    // ٢) سقف سلبي مرفوض
    A.doc.getElementById('party').value = 'SP-C1';
    A.doc.getElementById('limit').value = '-5';
    A.doc.getElementById('save').click();
    await wait(140);
    ok(/صفر أو أكبر/.test(A.doc.getElementById('msg').textContent), '٢) سقف سالب مرفوض', A.doc.getElementById('msg').textContent.slice(0, 40));

    // ٣) سقف ١٠٠٠
    A.doc.getElementById('limit').value = '1000';
    A.doc.getElementById('warn').value = '80';
    A.doc.getElementById('save').click();
    await wait(220);
    const lim = D.db.prepare("SELECT limit_amount,warn_pct FROM vendor_credit_limits WHERE party='SP-C1'").get();
    ok(lim && Number(lim.limit_amount) === 1000 && Number(lim.warn_pct) === 80, '٣) السقف ١٠٠٠ ونسبة التحذير ٨٠% اتحفظوا', JSON.stringify(lim));

    // ٤) بلا استخدام: «داخل السقف»
    ok(stateOf(A.doc) === 'داخل السقف', '٤) بلا استخدام ⇒ «داخل السقف»', String(stateOf(A.doc)));

    // ٥) استخدام ٩٠٠ (من فواتير غير مدفوعة) ⇒ «قرب السقف»
    D.db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,total,status,created_at) VALUES('INV-C1','SP-C1','مزود ائتمان','2026-12-28',900,'مفتوحة','2026-12-28T09:00:00Z')").run();
    A.doc.getElementById('check').click();
    await wait(250);
    ok(stateOf(A.doc) === 'قرب السقف', '٥أ) الشاشة بقت بتعرض «قرب السقف»', String(stateOf(A.doc)));
    const usedState = VC.gate('SP-C1').status;
    ok(usedState === 'قرب السقف', '٥) مستخدم ٩٠٠ من ١٠٠٠ ⇒ «قرب السقف»', usedState);

    // ٦) استخدام ١٢٠٠ ⇒ «فوق السقف»
    D.db.prepare("UPDATE invoices SET total=1200 WHERE invoice_no='INV-C1'").run();
    const overState = VC.gate('SP-C1').status;
    ok(overState === 'تجاوز', '٦) مستخدم ١٢٠٠ من ١٠٠٠ ⇒ «تجاوز»', overState);

    // ٧) موظف التشغيل مايحددش سقف
    const opsCk = cookieOf(await call('POST', '/api/login', { body: { username: 'ops1502', password: PW } }));
    const opsTry = await call('POST', '/api/vendor-admin/credit/limit', { cookie: opsCk, body: { party: 'SP-C1', limit: 5000 } });
    ok(opsTry.status === 403, '٧) موظف التشغيل مايحددش سقف (٤٠٣)', opsTry.status);

    // ٨) مزود مايفحصش سقف مزود تاني
    const vCk = cookieOf(await call('POST', '/api/login', { body: { username: '01001119941', password: PW } }));
    const vTry = await call('GET', '/api/vendor-admin/credit/check?party=SP-C2', { cookie: vCk });
    ok(vTry.status === 403, '٨) مزود مايفحصش سقف مزود تاني (٤٠٣)', vTry.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-CREDIT-LIMIT-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
