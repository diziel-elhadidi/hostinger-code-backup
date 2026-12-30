'use strict';
// test/e-receipt-1229.test.js — UJ-NEW-15 (٣٠ ديسمبر ٢٠٢٦)
// البند: إيصال إلكتروني برقم ثابت وبصمة — أي تعديل بعده يبان، والتحقق بيرفض.
const E = require('../ereceipt');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

(function numbering() {
  ok('الرقم تسلسلي بالشهر', E.receiptNo('2026-12-30T10:00:00Z', 1) === 'RC-202612-000001', E.receiptNo('2026-12-30T10:00:00Z', 1));
  ok('التسلسل بيتزود بالصفر', E.receiptNo('2026-01-05T10:00:00Z', 42) === 'RC-202601-000042', E.receiptNo('2026-01-05T10:00:00Z', 42));
  ok('شهر مختلف = بادئة مختلفة', E.receiptNo('2027-01-01T00:00:00Z', 1) === 'RC-202701-000001', E.receiptNo('2027-01-01T00:00:00Z', 1));
})();

(function validation() {
  const badAmount = E.validatePayment({ party: 'CL-1', amount: 0 });
  ok('مبلغ صفر = مرفوض', badAmount.ok === false && badAmount.code === 'BAD_AMOUNT', badAmount);
  const noParty = E.validatePayment({ amount: 100 });
  ok('من غير طرف = مرفوض', noParty.ok === false && noParty.code === 'BAD_PARTY', noParty);
  const badMethod = E.validatePayment({ party: 'CL-1', amount: 100, method: 'BITCOIN' });
  ok('طريقة دفع مجهولة = مرفوضة', badMethod.ok === false && badMethod.code === 'BAD_METHOD', badMethod);
  ok('كل خطأ مكتوب عربي وإنجليزي', badAmount.ar && badAmount.en && noParty.ar && noParty.en, null);
  const okMethod = E.validatePayment({ party: 'CL-1', amount: 100, method: 'instapay' });
  ok('الطريقة بتتوحّد بحروف كبيرة', okMethod.ok === true && okMethod.method === 'INSTAPAY', okMethod);
})();

(function building() {
  const r = E.buildReceipt({ party: 'CL-1', amount: 1500.5, currency: 'egp', method: 'CASH', operation: 'op-9' }, { at: '2026-12-30T10:00:00Z', seq: 7 });
  ok('الإيصال اتبنى برقم الشهر', r.ok === true && r.number === 'RC-202612-000007', r);
  ok('المبلغ اتقرب لقرشين', r.amount === 1500.5, r.amount);
  ok('العملة والطريقة بحروف كبيرة + عربي وإنجليزي', r.currency === 'EGP' && r.method === 'CASH' && r.method_ar === 'نقدي' && r.method_en === 'Cash', r);
  ok('كود النقلة بحروف كبيرة', r.operation === 'OP-9', r.operation);
  ok('حالة «صادر» بلغتين', r.state === 'ISSUED' && r.state_ar === 'صادر' && r.state_en === 'Issued', r.state);
  ok('البصمة موجودة و٣٢ حرف', typeof r.checksum === 'string' && r.checksum.length === 32, r.checksum);
})();

(function checksumAndTamper() {
  const base = { party: 'CL-1', amount: 1500.5, currency: 'EGP', method: 'CASH', operation: 'OP-9' };
  const a = E.buildReceipt(base, { at: '2026-12-30T10:00:00Z', seq: 7 });
  const b = E.buildReceipt(base, { at: '2026-12-30T10:00:00Z', seq: 7 });
  ok('نفس المدخلات = نفس البصمة (ثابتة)', a.checksum === b.checksum, [a.checksum, b.checksum]);
  ok('التحقق بيعدّي على الإيصال السليم', E.verifyReceipt(a).ok === true, E.verifyReceipt(a));

  const tamperedAmount = Object.assign({}, a, { amount: 9999 });
  ok('تغيير المبلغ = بصمة مش مطابقة', E.verifyReceipt(tamperedAmount).ok === false && E.verifyReceipt(tamperedAmount).code === 'TAMPERED', E.verifyReceipt(tamperedAmount));

  const tamperedParty = Object.assign({}, a, { party: 'CL-2' });
  ok('تغيير الطرف = مرفوض', E.verifyReceipt(tamperedParty).ok === false, null);

  const tamperedMethod = Object.assign({}, a, { method: 'CHEQUE' });
  ok('تغيير طريقة الدفع = مرفوض', E.verifyReceipt(tamperedMethod).ok === false, null);

  const tamperedDate = Object.assign({}, a, { paid_at: '2026-12-31T10:00:00Z' });
  ok('تغيير التاريخ = مرفوض', E.verifyReceipt(tamperedDate).ok === false, null);

  const noteChange = Object.assign({}, a, { note: 'ملاحظة اتضافت بعد الإصدار' });
  ok('الملاحظة مش جوّه البصمة (تعديلها مش تلاعب)', E.verifyReceipt(noteChange).ok === true, E.verifyReceipt(noteChange));

  ok('رسالة التلاعب بلغتين', E.verifyReceipt(tamperedAmount).ar && E.verifyReceipt(tamperedAmount).en, E.verifyReceipt(tamperedAmount));
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('UJ-NEW-15 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
