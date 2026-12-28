// UJ-BOL-FEE-SPEC — ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): رسم البوليصة الورقية ٢٥٠ من الإعدادات،
//   بند مستقل في الفاتورة **بس لو العميل طلبها**، قابل للتعديل لكل نقلة، وبيتقفل عند أول دفعة.
const H = require('./_evharness').boot('ujv-bol-fee-spec');
const D = H.D, BF = require('../bolfee'), S = require('../settle'), assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
H.ins('parties', { code: 'CL-B1', name: 'عميل بوليصة', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد' });
H.ins('offers', { code: 'OF-B1', client: 'CL-B1', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'أ', to_place: 'ب', tons: 20, price: 61500, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
H.ins('operations', { code: 'OP-B1', offer: 'OF-B1', client: 'CL-B1', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: 61500, qty: 1, s_rate: 49500, calc: 'مقطوع', c_vat: 'نعم' });
H.ins('operations', { code: 'OP-B2', offer: 'OF-B1', client: 'CL-B1', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: 61500, qty: 1, s_rate: 49500, calc: 'مقطوع', c_vat: 'لا' });
if (D.bump) D.bump();
// ١) الافتراضي من الإعدادات
const def = BF.feeFor('OP-B1');
assert.strictEqual(r2(def.fee), 250, 'الافتراضي ٢٥٠ من الإعدادات — الفعلي ' + def.fee);
// ٢) مبلغ مختلف على نقلة واحدة + تسجيل مين وامتى وليه
BF.setOverride('OP-B1', 400, 'العميل طلب نسخة ورقية إضافية', { username: 'acc1' });
const ov = BF.feeFor('OP-B1');
assert.strictEqual(r2(ov.fee), 400, 'التعديل على النقلة = ٤٠٠ — الفعلي ' + ov.fee);
const aud = D.db.prepare("SELECT * FROM audit WHERE entity='operations' AND code='OP-B1' ORDER BY id DESC LIMIT 1").get();
assert.ok(aud, 'تعديل الرسم متسجل في التدقيق');
assert.strictEqual(String(aud.user), 'acc1', 'مين عدّل — الفعلي ' + (aud && aud.user));
// ٣) من غير طلب = ٠ وسطر مش موجود (settle)
const s2 = S.settle('OP-B2', { by: 't' });
assert.strictEqual(r2(s2.paper_bol_fee), 0, 'نقلة مش طالبة البوليصة ⇒ ٠ — الفعلي ' + s2.paper_bol_fee);
assert.strictEqual(r2(s2.subtotal), 63345, 'قبل الضريبة بدون بوليصة');
// ٤) طالبة = البند في الفاتورة (settle)
const s1 = S.settle('OP-B1', { by: 't' });
assert.strictEqual(r2(s1.paper_bol_fee), 400, 'البند ٤٠٠ في الفاتورة — الفعلي ' + s1.paper_bol_fee);
assert.strictEqual(r2(s1.subtotal), 63745, 'قبل الضريبة = ٦٣٣٤٥ + ٤٠٠ — الفعلي ' + s1.subtotal);
// ٥) القفل عند أول دفعة
// الفاتورة الأول وبعدها الدفعة (الترتيب مهم — الدفعة بترتبط بالفاتورة)
// الدفعة بتحصل على النقلة نفسها — نستخدم دفعة فاتورة حقيقية عبر createFromOp (المسار الحقيقي)
try { require('../invoices').createFromOp({ opCode: 'OP-B1', user: 'tester' }); } catch (e) { console.log('  (createFromOp: ' + e.message + ')'); }
try { const invNo = (D.db.prepare("SELECT invoice_no FROM invoices WHERE op_code='OP-B1'").get() || {}).invoice_no;
  if (invNo) D.db.prepare("INSERT INTO invoice_payments(invoice_no,at,amount,currency,voided_at) VALUES(?,?,?,?,NULL)").run(invNo, D.now(), 1000, 'جنيه'); } catch (e) { console.log('  (payment: ' + e.message + ')'); }
if (D.bump) D.bump();
let frozen = null; try { BF.setOverride('OP-B1', 500, 'محاولة بعد الدفع', { username: 'acc1' }); } catch (e) { frozen = e; }
assert.ok(frozen, 'تعديل بعد أول دفعة مرفوض');
assert.strictEqual(frozen.code, 'RATE_FROZEN', 'كود الرفض RATE_FROZEN — الفعلي ' + (frozen && frozen.code));
console.log('UJ-BOL-FEE-SPEC PASS ' + JSON.stringify({ default_fee: 250, override: 400, not_requested: 0, requested_subtotal: 63745, frozen: frozen.code }));
H.done(null, { pass: 11 });
