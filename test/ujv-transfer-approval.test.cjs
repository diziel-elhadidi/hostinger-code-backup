// UJ-TRANSFER-APPROVAL — قرار محمد ٢٨ ديسمبر ١٢:٥٦ (بند ٦): «التحويلة تحتاج موافقة العميل على السعر الجديد».
// فرق التحويلة (c_div) مايدخلش سعر العميل غير لما يكون معتمد؛ قبل كده بيتحسب كاقتراح (c_div_pending) ومابيتحاسبش.
const H = require('./_evharness').boot('ujv-transfer-approval');
const D = H.D, K = require('../compute'), assert = require('assert');
const PRICE = 61500, SUPPLIER = 49500, DIV = 3000;
D.setSetting('insurance_premium', 'off'); D.bump();
function trip(sfx, approved) {
  H.ins('parties', { code: 'CL-' + sfx, name: 'عميل', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('offers', { code: 'OF-' + sfx, client: 'CL-' + sfx, client_name: 'عميل', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: PRICE, trucks_needed: 1, pay_terms: 'كاش', currency: 'جنيه', is_test: 0 });
  const op = { code: 'OP-' + sfx, offer: 'OF-' + sfx, client: 'CL-' + sfx, supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: PRICE, qty: 1, s_rate: SUPPLIER, calc: 'مقطوع', c_vat: 'نعم', c_cur: 'جنيه', start_date: '2026-12-20', c_div: DIV, is_test: 0 };
  if (approved) op.c_div_approved = 'نعم';
  H.ins('operations', op); D.bump();
  return K.computeAll().maps.ops.get('OP-' + sfx) || {};
}
// ١) من غير موافقة: التحويلة مابتدخلش سعر العميل، وبتظهر كاقتراح
const a = trip('A', false);
assert.strictEqual(Number(a.client_price), PRICE, 'من غير موافقة: سعر العميل = ٦١٥٠٠ — الفعلي ' + a.client_price);
assert.strictEqual(Number(a.c_div_pending), DIV, 'التحويلة ظاهرة كاقتراح = ٣٠٠٠ — الفعلي ' + a.c_div_pending);
// ٢) بموافقة العميل: بتدخل السعر
const b = trip('B', true);
assert.strictEqual(Number(b.client_price), PRICE + DIV, 'بموافقة: سعر العميل = ٦٤٥٠٠ — الفعلي ' + b.client_price);
assert.strictEqual(Number(b.c_div_pending), 0, 'مفيش اقتراح معلّق بعد الموافقة — الفعلي ' + b.c_div_pending);
console.log('UJ-TRANSFER-APPROVAL PASS ' + JSON.stringify({ unapproved_client_price: Number(a.client_price), pending: Number(a.c_div_pending), approved_client_price: Number(b.client_price) }));
H.done(null, { pass: 4 });   // 2026-12-31 (أمر main): إعلان عدد الفحوص — الهارنس بيرفض صفر فحوص
