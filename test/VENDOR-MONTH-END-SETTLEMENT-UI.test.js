'use strict';
// ============================================================================
// P40 · VENDOR-MONTH-END-SETTLEMENT-UI — شاشة تسوية آخر الشهر (فلوس)
// سلوكي: كشف الحساب بيجمع البنود · القفل بيعمل قيد مرة واحدة · تشغيله تاني مابيكررش · المزود مايقفلش.
//   node test/VENDOR-MONTH-END-SETTLEMENT-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vsettle');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
require(path.join(ROOT, 'vendorsettle.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);

const PW = 'Abc12345';
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
mkUser('acc1503', 'accountant');
mkUser('ops1503', 'operations');
mkUser('01001119951', 'portal', 'SP-S3');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-S3','مزود تسوية','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,total,status,created_at) VALUES('INV-S1','SP-S3','مزود تسوية','2026-12-10',1000,'مفتوحة','2026-12-10T09:00:00Z')").run();
D.db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,total,status,created_at) VALUES('INV-S2','SP-S3','مزود تسوية','2026-12-20',500,'مفتوحة','2026-12-20T09:00:00Z')").run();

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'settle.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'settle.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/settle.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(30);
  return { doc: dom.window.document, ck, login: lg.status };
}
const sumText = (doc) => (doc.querySelector('[data-summary]') || {}).textContent || '';

server.listen(0, '127.0.0.1', async () => {
  try {
    const A = await open('acc1503');
    ok(A.login === 200 && A.ck, '١) دخول المحاسب بجلسة حقيقية', A.login);

    A.doc.getElementById('party').value = 'SP-S3';
    A.doc.getElementById('period').value = '2026-12';
    A.doc.getElementById('statement').click();
    await wait(200);
    const st = sumText(A.doc);
    ok(/الرصيد: 1500/.test(st), '٢) كشف الحساب بيجمع ١٠٠٠ + ٥٠٠ = ١٥٠٠', st.slice(0, 140));
    ok(Array.from(A.doc.querySelectorAll('[data-line]')).length === 2, '٣) والبنود الاتنين معروضة', A.doc.querySelectorAll('[data-line]').length);

    // ٤) القفل
    A.doc.getElementById('close').click();
    await wait(350);
    const s1 = D.db.prepare("SELECT * FROM vendor_settlements WHERE party='SP-S3' AND period='2026-12'").get();
    ok(!!s1, '٤) التسوية اتقفلت واتسجلت', JSON.stringify(s1 && { p: s1.period, a: s1.balance }));
    ok(/التسوية: مقفولة/.test(sumText(A.doc)), '٥) والشاشة بقت بتقول «مقفولة»', sumText(A.doc).slice(0, 140));

    // ٦) القفل تاني مابيكررش
    const glBefore = D.db.prepare("SELECT COUNT(*) c FROM gl_entries").get().c;
    A.doc.getElementById('close').click();
    await wait(300);
    const glAfter = D.db.prepare("SELECT COUNT(*) c FROM gl_entries").get().c;
    ok(glAfter === glBefore, '٦) القفل التاني مابيعملش قيد جديد', glBefore + ' ⇒ ' + glAfter);

    // ٧) المزود مايقفلش حسابه
    const vCk = cookieOf(await call('POST', '/api/login', { body: { username: '01001119951', password: PW } }));
    const vTry = await call('POST', '/api/vendor-admin/settlements/close', { cookie: vCk, body: { party: 'SP-S3', period: '2026-12' } });
    ok(vTry.status === 403, '٧) المزود مايقفلش تسويته (٤٠٣)', vTry.status);

    // ٨) التشغيل مايقفلش كمان
    const opsCk = cookieOf(await call('POST', '/api/login', { body: { username: 'ops1503', password: PW } }));
    const opsTry = await call('POST', '/api/vendor-admin/settlements/close', { cookie: opsCk, body: { party: 'SP-S3', period: '2026-12' } });
    ok(opsTry.status === 403, '٨) موظف التشغيل مايقفلش تسوية (٤٠٣)', opsTry.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-MONTH-END-SETTLEMENT-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
