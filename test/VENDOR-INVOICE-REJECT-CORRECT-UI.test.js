'use strict';
// ============================================================================
// P40 · VENDOR-INVOICE-REJECT-CORRECT-UI — شاشة رفض/تصحيح فاتورة المزود (فلوس)
// سلوكي: الرفض بلا سبب مرفوض · الرفض بسبب بيغيّر الحالة · التصحيح بيعمل فاتورة جديدة مربوطة بالأصل.
//   node test/VENDOR-INVOICE-REJECT-CORRECT-UI.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vinvui');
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
const mkUser = (u, role, party) => { const { salt, hash } = D.hashPw(PW); D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run(u, role, u, salt, hash, party || null); return u; };
mkUser('acc1498', 'accountant');
mkUser('ops1498', 'operations');
mkUser('01001119921', 'portal', 'SP-I1');
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-I1','مزود فواتير','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,total,status,created_at) VALUES('INV-R1','SP-I1','مزود فواتير','2026-12-28',3500,'مفتوحة','2026-12-28T09:00:00Z')").run();
D.db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,total,status,created_at) VALUES('INV-R2','SP-I1','مزود فواتير','2026-12-28',2000,'مفتوحة','2026-12-28T09:00:00Z')").run();

const HTML = fs.readFileSync(path.join(ROOT, 'private', 'vendor', 'invoice.html'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'invoice.js'), 'utf8');
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(u) {
  const lg = await call('POST', '/api/login', { body: { username: u, password: PW } });
  const ck = cookieOf(lg);
  const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/vendor/invoice.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = (url, opt) => {
    const m = (opt && opt.method) || 'GET';
    let body = null; try { body = opt && opt.body ? JSON.parse(opt.body) : null; } catch (e) { }
    return call(m, String(url), { cookie: ck, body }).then((r) => ({ ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(String(r.body == null ? '' : r.body)) }));
  };
  dom.window.eval(JS);
  await wait(30);
  return { doc: dom.window.document, ck, login: lg.status };
}

server.listen(0, '127.0.0.1', async () => {
  try {
    const A = await open('acc1498');
    ok(A.login === 200 && A.ck, '١) دخول المحاسبة بجلسة حقيقية', A.login);

    // ٢) رفض بلا سبب
    A.doc.getElementById('invoice').value = 'INV-R1';
    A.doc.getElementById('reject').click();
    await wait(120);
    const s1 = D.db.prepare("SELECT status FROM invoices WHERE invoice_no='INV-R1'").get();
    ok(s1.status === 'مفتوحة' && /٥ حروف/.test(A.doc.getElementById('msg').textContent), '٢) رفض بلا سبب مرفوض والحالة ما اتغيرتش', s1.status);

    // ٣) رفض بسبب
    A.doc.getElementById('reason').value = 'الكمية مش مطابقة';
    A.doc.getElementById('reject').click();
    await wait(200);
    const s2 = D.db.prepare("SELECT status FROM invoices WHERE invoice_no='INV-R1'").get();
    ok(s2.status === 'مرفوضة', '٣) الرفض بسبب ⇒ الحالة «مرفوضة»', s2.status);
    const ev = D.db.prepare("SELECT action,reason FROM vendor_invoice_events WHERE invoice_no='INV-R1' ORDER BY id DESC LIMIT 1").get();
    ok(ev && ev.action && /الكمية مش مطابقة/.test(String(ev.reason || '')), '٤) والسبب متسجل في أحداث الفاتورة', JSON.stringify(ev));

    // ٥) تصحيح بإجمالي غلط
    A.doc.getElementById('invoice').value = 'INV-R2';
    A.doc.getElementById('total').value = '0';
    A.doc.getElementById('reason').value = 'تصحيح الإجمالي';
    A.doc.getElementById('correct').click();
    await wait(140);
    const s3 = D.db.prepare("SELECT status,total FROM invoices WHERE invoice_no='INV-R2'").get();
    ok(s3.status === 'مفتوحة' && Number(s3.total) === 2000, '٥) تصحيح بإجمالي صفر مرفوض (الحالة والمبلغ زي ما هما)', JSON.stringify(s3));

    // ٦) تصحيح بإجمالي سليم ⇒ فاتورة جديدة مربوطة بالأصل
    A.doc.getElementById('total').value = '2400';
    A.doc.getElementById('correct').click();
    await wait(220);
    const s4 = D.db.prepare("SELECT status FROM invoices WHERE invoice_no='INV-R2'").get();
    const child = D.db.prepare("SELECT invoice_no,total FROM invoices WHERE invoice_no<>'INV-R2' AND party_code='SP-I1' AND total=2400 ORDER BY id DESC LIMIT 1").get();
    ok(s4.status === 'مصححة', '٦) الفاتورة الأصلية بقت «مصححة»', s4.status);
    ok(!!child, '٧) واتعملت فاتورة جديدة بإجمالي ٢٤٠٠', JSON.stringify(child));

    // ٨) الأحداث بتظهر في الشاشة
    A.doc.getElementById('invoice').value = 'INV-R2';
    A.doc.getElementById('load').click();
    await wait(160);
    const rows = Array.from(A.doc.querySelectorAll('[data-event]'));
    ok(rows.length >= 1, '٨) الشاشة بتعرض أحداث الفاتورة', rows.length);

    // ٩) الصلاحيات: التشغيل والمزود ممنوعين
    const opsCk = cookieOf(await call('POST', '/api/login', { body: { username: 'ops1498', password: PW } }));
    const opsTry = await call('POST', '/api/vendor-admin/invoices/reject', { cookie: opsCk, body: { invoice_no: 'INV-R1', reason: 'محاولة من التشغيل' } });
    ok(opsTry.status === 403, '٩) موظف التشغيل مايرفضش فاتورة (٤٠٣)', opsTry.status);
    const vCk = cookieOf(await call('POST', '/api/login', { body: { username: '01001119921', password: PW } }));
    const vTry = await call('POST', '/api/vendor-admin/invoices/correct', { cookie: vCk, body: { invoice_no: 'INV-R1', total: 100, reason: 'مزود بيصحح' } });
    ok(vTry.status === 403, '١٠) المزود مايصححش فاتورته (٤٠٣)', vTry.status);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-INVOICE-REJECT-CORRECT-UI pass=' + pass + ' fail=' + fail);
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
