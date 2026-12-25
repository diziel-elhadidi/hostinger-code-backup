'use strict';
// test/credit189.test.cjs — بند ١٨٩: رصيد دائن للعميل (أقل من ٥٠٠٠) ورد بقيد عكسي (٥٠٠٠ وأكتر).
const path = require('node:path'); const fs = require('node:fs');
// قاعدة الاختبار: لو DATA_DIR متحدد من البيئة نستخدمه زي ما هو (وما نمسحوش)، وإلا نعمل مجلد جوّه الشجرة.
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.CREDIT_DIR || path.join(__dirname, '..', '.testdata-credit');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
try { const mp = require.resolve('../moneydocs'); require.cache[mp] = { id: mp, filename: mp, loaded: true, exports: { allows: () => true } }; } catch (e) {}
const D = require('../db'); const IV = require('../invoices');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;

// ---- helpers ----
const a1 = IV.addCredit({ party: 'CL-1', cur: 'جنيه', amount: 3000, source: 'اختبار', ref: 'INV-T-1', user: { username: 'acc' } });
ok(a1 && a1.state === 'رصيد' && a1.amount === 3000, 'زيادة ٣٠٠٠ = رصيد دائن', JSON.stringify(a1));
ok(IV.creditOf('CL-1', 'جنيه') === 3000, 'رصيد العميل ٣٠٠٠');
const a2 = IV.addCredit({ party: 'CL-2', cur: 'جنيه', amount: 6000, source: 'اختبار', ref: 'INV-T-2', user: { username: 'acc' } });
ok(a2 && a2.state === 'رد مطلوب', 'زيادة ٦٠٠٠ = رد مطلوب مش رصيد', JSON.stringify(a2));
ok(IV.creditOf('CL-2', 'جنيه') === 0, '٦٠٠٠ مش محسوبة رصيد متاح');

// ---- الاستخدام الآلي ----
db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,currency,subtotal,total,status,is_test,created_at) VALUES('INV-U-1','CL-1','عميل','2026-12-18','جنيه',5000,5000,'صادرة',0,?)").run(new Date().toISOString());
const used = IV.useCredit('CL-1', 'جنيه', 5000, 'INV-U-1', { username: 'acc' });
ok(used === 3000, 'استخدام الرصيد اتحدد بالمتاح (٣٠٠٠ من ٥٠٠٠)', String(used));
ok(IV.creditOf('CL-1', 'جنيه') === 0, 'الرصيد اتستهلك بالكامل');
const pay = db.prepare("SELECT * FROM invoice_payments WHERE invoice_no='INV-U-1'").all();
ok(pay.length === 1 && pay[0].method === 'رصيد دائن' && Math.round(pay[0].amount) === 3000, 'اتسجلت دفعة بطريقة «رصيد دائن»', JSON.stringify(pay));

// ---- مسار الدفع: مفيش رفض للزيادة ----
function mkInv(no, total) { db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,currency,subtotal,total,status,is_test,created_at) VALUES(?,'CL-3','عميل','2026-12-18','جنيه',?,?,'صادرة',0,?)").run(no, total, total, new Date().toISOString()); }
async function payRoute(no, amount) {
  let out = null;
  const ctx = { req: {}, res: {}, p: ['invoices', no, 'payments'], method: 'POST', u: { id: 1, username: 'acc', role: 'accountant', name: 'acc' },
    send: (res, code, body) => { out = { code: code, body: body }; }, readBody: async () => ({ amount: amount, method: 'تحويل بنكي' }), bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; } };
  try { await IV.route(ctx); } catch (e) { out = { code: e.status || 500, body: { error: e.message } }; }
  return out;
}
(async () => {
  mkInv('INV-P-1', 10000);
  const r1 = await payRoute('INV-P-1', 12000);
  ok(r1 && r1.code === 200 && r1.body.ok, 'دفعة ١٢٠٠٠ على فاتورة ١٠٠٠٠ اتقبلت (مفيش OVERPAY)', JSON.stringify(r1));
  ok(r1 && r1.body.credit && r1.body.credit.state === 'رصيد' && r1.body.credit.amount === 2000, 'الزيادة ٢٠٠٠ اتسجلت رصيد', JSON.stringify(r1 && r1.body.credit));
  ok(r1 && Math.round(r1.body.outstanding) === 0, 'الفاتورة اتقفلت بالكامل');
  mkInv('INV-P-2', 10000);
  const r2 = await payRoute('INV-P-2', 17000);
  ok(r2 && r2.body.credit && r2.body.credit.state === 'رد مطلوب' && r2.body.credit.amount === 7000, 'زيادة ٧٠٠٠ = رد مطلوب بقيد عكسي', JSON.stringify(r2 && r2.body.credit));
  ok(IV.creditOf('CL-3', 'جنيه') === 2000, 'رصيد CL-3 المتاح ٢٠٠٠ بس (٧٠٠٠ مش رصيد)', String(IV.creditOf('CL-3', 'جنيه')));
  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
