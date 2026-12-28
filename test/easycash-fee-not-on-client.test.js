'use strict';
// ============================================================================
// EASYCASH-FEE-NOT-ON-CLIENT — الجزء الفني: فرق الرسم مش بيوقّع الدفع.
//   (١) فرق في حدود سماحية الرسم (٢٪ أو ٢ ج): البوليصة بتتسجل بالمستحق والفرق في عمود fee.
//   (٢) فرق أكبر من السماحية: الدفعة بتتسجل «معلقة» بمبلغها المستلم — مش بترمي AMOUNT_MISMATCH
//       ومش بتضيع دفعة حقيقية. (مسار برود server.js:1556 كان بيبعت flag؛ الافتراضي بقى flag كمان.)
//   (٣) نفس easykashRef تاني = مكرر (الحماية اللي بتمنع تسجيل الدفعة مرتين).
//   إضافة الرسم على إجمالي العميل قاعدة فلوس — مستنية قرار محمد، مش هنا.
//   node test/easycash-fee-not-on-client.test.js
// ============================================================================
const crypto = require('node:crypto');
const H = require('./_evharness').boot('ekfee');
const EK = require('../easykash');
const secret = 'fee-secret';
const sign = (p) => { p.signatureHash = crypto.createHmac('sha512', secret).update(EK.callbackBaseString(p)).digest('hex'); return p; };
const mkStore = () => { const rows = []; return { rows, has: (r) => rows.some((x) => x.ref === r), insert: (r) => rows.push(r) }; };
const pay = (amount, ref) => sign({ ProductCode: 'PC1', Amount: amount, ProductType: 'trip', PaymentMethod: 'card', status: 'PAID', customerReference: 'bol-88-balance', easykashRef: ref, BuyerName: 'عميل' });

{
  const st = mkStore();
  const r = EK.applyCallback({ payload: pay(1010, 'EK-FEE-1'), secret, expectedAmount: 1000, store: st });
  H.ok(r.applied === true && r.fee === 10 && r.base === 1000, 'EASYCASH-FEE-NOT-ON-CLIENT: فرق في السماحية بيتسجل رسم مزود والبوليصة بالمستحق', JSON.stringify({ fee: r.fee, base: r.base }));
  H.ok(st.rows.length === 1 && st.rows[0].status === 'مدفوعة', 'EASYCASH-FEE-NOT-ON-CLIENT: صف واحد بحالة مدفوعة', JSON.stringify(st.rows[0] && { amount: st.rows[0].amount, fee: st.rows[0].fee, status: st.rows[0].status }));
}
{
  const st = mkStore();
  let err = null, r = null;
  try { r = EK.applyCallback({ payload: pay(1100, 'EK-FEE-2'), secret, expectedAmount: 1000, store: st }); } catch (e) { err = e; }
  H.ok(!err, 'EASYCASH-FEE-NOT-ON-CLIENT: الفرق الكبير مش بيرمي AMOUNT_MISMATCH', err && err.message);
  H.ok(r && r.applied === true && r.flagged === true, 'EASYCASH-FEE-NOT-ON-CLIENT: الدفعة اتسجلت ومعلّمة معلقة', r && JSON.stringify({ applied: r.applied, flagged: r.flagged }));
  H.ok(st.rows.length === 1 && st.rows[0].status === 'معلقة' && Number(st.rows[0].amount) === 1100, 'EASYCASH-FEE-NOT-ON-CLIENT: الصف متسجل بمبلغه المستلم وحالته معلقة', JSON.stringify(st.rows[0] && { amount: st.rows[0].amount, status: st.rows[0].status }));
}
{
  const st = mkStore();
  EK.applyCallback({ payload: pay(1000, 'EK-FEE-3'), secret, expectedAmount: 1000, store: st });
  const dup = EK.applyCallback({ payload: pay(1000, 'EK-FEE-3'), secret, expectedAmount: 1000, store: st });
  H.ok(dup.duplicate === true && st.rows.length === 1, 'EASYCASH-FEE-NOT-ON-CLIENT: نفس easykashRef = دفعة واحدة', JSON.stringify({ dup: dup.duplicate, rows: st.rows.length }));
}
H.done('إيزي كاش: الرسم الكبير بيتسجل معلقة بدل ما يوقّع الدفع');
