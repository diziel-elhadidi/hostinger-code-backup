'use strict';
// ============================================================================
// P40 · VENDOR-INVOICE-REJECT-CORRECT — رفض/تصحيح فاتورة مزود + قيد عكسي + إشعار
// التيست بينادي الكود الحقيقي (vendorinvoice.js + gl.js).
//   node test/VENDOR-INVOICE-REJECT-CORRECT.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vinv');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VI = require(path.join(ROOT, 'vendorinvoice'));
const VC = require(path.join(ROOT, 'vendorcredit'));
const VS = require(path.join(ROOT, 'vendorsettle'));
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
const now = () => D.now();

ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-R1', 'مزود فواتير', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO users(username,role,party,active,name) VALUES(?,?,?,?,?)", 'spr1', 'portal', 'SP-R1', 1, 'مزود فواتير');
const inv = (no, total, status) => ins("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,total,status,created_at) VALUES(?,?,?,?,?,?,?)", no, 'SP-R1', 'مزود فواتير', '2026-12-15', total, status || 'مفتوحة', now());
inv('INV-R1', 5000);
inv('INV-R2', 3000);
inv('INV-R3', 2000);   // هنسيبها مفتوحة كضابط إيجابي

const acc = { id: 2, role: 'accountant', username: 'qa.acc' };
const supplier = { id: 5, role: 'portal', party: 'SP-R1', username: 'spr1' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: acc, res: {}, body: null, url: new URL('http://x/api/vendor-admin/invoices') }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await VI.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}

(async () => {
  try {
    // ضابط إيجابي: قبل الرفض الفواتير داخلة في المستخدم
    ok(VC.usedOf('SP-R1') === 10000, '١) قبل الرفض: المستخدم ١٠٠٠٠ (٣ فواتير)', String(VC.usedOf('SP-R1')));

    // PERM + تحقق
    await expectThrow('المزود مايرفضش فاتورة ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'invoices', 'reject'], method: 'POST', u: supplier, body: { invoice_no: 'INV-R1', reason: 'مش مقبول' } }), 403);
    await expectThrow('رفض بلا سبب ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'invoices', 'reject'], method: 'POST', body: { invoice_no: 'INV-R1', reason: 'خ' } }), 400);
    await expectThrow('فاتورة مش موجودة ⇒ ٤٠٤', () => call({ p: ['vendor-admin', 'invoices', 'reject'], method: 'POST', body: { invoice_no: 'INV-NOPE', reason: 'سبب كافي' } }), 404);

    // قيد مرحّل مربوط بالفاتورة ⇒ الرفض بيعكسه
    const GL = require(path.join(ROOT, 'gl'));
    const ge = GL.create({ entry_date: '2026-12-15', memo: 'فاتورة مزود INV-R1', ref: 'INV-R1', lines: [
      { account_code: '1120', party_code: 'SP-R1', debit: 5000, credit: 0, note: 'مستحق' },
      { account_code: '1110', party_code: 'SP-R1', debit: 0, credit: 5000, note: 'دائن' },
    ] }, acc);
    D.db.prepare("UPDATE gl_entries SET status='posted' WHERE id=?").run(ge.id);

    let r = await call({ p: ['vendor-admin', 'invoices', 'reject'], method: 'POST', body: { invoice_no: 'INV-R1', reason: 'السعر أعلى من المتفق' } });
    ok(r.c.sent.code === 200 && r.c.sent.payload.status === VI.REJECTED, '٢) رفض الفاتورة بسبب ⇒ «مرفوضة»', JSON.stringify(r.c.sent.payload));
    const orig = D.db.prepare("SELECT status FROM gl_entries WHERE id=?").get(ge.id);
    const revEntry = D.db.prepare("SELECT * FROM gl_entries WHERE reversal_of=?").get(ge.id);
    ok(orig.status === 'reversed' && !!revEntry, '٣) القيد الأصلي اتعكس واتعمل قيد عكسي مربوط بيه', JSON.stringify({ s: orig.status, rev: !!revEntry }));
    ok(r.c.sent.payload.reversal_no === revEntry.no, '٤) رقم القيد العكسي متسجل على حدث الرفض', JSON.stringify(r.c.sent.payload.reversal_no));
    ok(D.db.prepare("SELECT status FROM invoices WHERE invoice_no='INV-R1'").get().status === VI.REJECTED, '٥) حالة الفاتورة اتغيرت في الجدول', '');

    // الفاتورة المرفوضة مابتدخلش المستخدم ولا التسوية
    ok(VC.usedOf('SP-R1') === 5000, '٦) المستخدم بعد الرفض ٥٠٠٠ (INV-R1 خرجت)', String(VC.usedOf('SP-R1')));
    const stm = VS.statement('SP-R1', '2026-12');
    ok(stm.open_total === 5000 && stm.invoices_count === 2, '٧) كشف الحساب مستثني الفاتورة المرفوضة', JSON.stringify({ t: stm.open_total, n: stm.invoices_count }));

    // الإشعار
    const n = D.db.prepare("SELECT title,body FROM notifications WHERE user_id=(SELECT id FROM users WHERE username='spr1') ORDER BY id DESC LIMIT 1").get();
    ok(!!n && /مرفوضة/.test(String(n.title || '')) && /السعر أعلى/.test(String(n.body || '')), '٨) إشعار الرفض وصل للمزود بالسبب', JSON.stringify(n));

    // التصحيح
    await expectThrow('تصحيح بإجمالي صفر ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'invoices', 'correct'], method: 'POST', body: { invoice_no: 'INV-R2', total: 0, reason: 'غلط' } }), 400);
    r = await call({ p: ['vendor-admin', 'invoices', 'correct'], method: 'POST', body: { invoice_no: 'INV-R2', total: 2500, reason: 'خصم مش محسوب' } });
    ok(r.c.sent.code === 200 && r.c.sent.payload.new_invoice_no === 'INV-R2-R1', '٩) التصحيح عمل فاتورة جديدة مربوطة بالأصل', JSON.stringify(r.c.sent.payload));
    const nw = D.db.prepare("SELECT * FROM invoices WHERE invoice_no='INV-R2-R1'").get();
    ok(!!nw && nw.total === 2500 && nw.party_code === 'SP-R1' && /INV-R2/.test(String(nw.notes || '')), '١٠) الفاتورة الجديدة بإجمالي ٢٥٠٠ ومربوطة بالأصل', JSON.stringify(nw && { t: nw.total, n: nw.notes }));
    ok(D.db.prepare("SELECT status FROM invoices WHERE invoice_no='INV-R2'").get().status === VI.CORRECTED, '١١) الأصل بقى «مصححة»', '');
    ok(VC.usedOf('SP-R1') === 4500, '١٢) المستخدم بقى ٤٥٠٠ (٢٠٠٠ + ٢٥٠٠ المصححة)', String(VC.usedOf('SP-R1')));

    // الأحداث + التقرير
    r = await call({ p: ['vendor-admin', 'invoices', 'events'], method: 'GET', url: new URL('http://x/api/vendor-admin/invoices/events') });
    ok(r.c.sent.code === 200 && r.c.sent.payload.totals.rejects === 1 && r.c.sent.payload.totals.corrections === 1, '١٣) سجل الأحداث فيه رفض واحد وتصحيح واحد', JSON.stringify(r.c.sent.payload.totals));
    await expectThrow('أحداث الفواتير للمزود ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'invoices', 'events'], method: 'GET', u: supplier }), 403);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-INVOICE-REJECT-CORRECT pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
