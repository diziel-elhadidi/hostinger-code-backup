// UJ-SETTLE-SINGLE-SOURCE — ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): دالة واحدة `settle` تحسب التوزيع كله.
//   المرجع ٦١٥٠٠/٤٩٥٠٠: عربية ٤٩٥٠٠ · وكيل ١٢٣٠ · ديزل ١٠٧٧٠ · إداري ١٨٤٥ · قبل الضريبة ٦٣٣٤٥ · ضريبة ٨٨٦٨٫٣٠ · إجمالي ٧٢٢١٣٫٣٠.
//   الوعاء بالحالتين: «الإجمالي» ⇒ ٧٢٢١٣٫٣٠ · «عمولة» ⇒ ٦٤٨٥٢٫٨٠. البوليصة ٢٥٠ بند مستقل لما العميل يطلبها.
const H = require('./_evharness').boot('ujv-settle-single-source');
const D = H.D, S = require('../settle'), assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
H.ins('parties', { code: 'CL-S1', name: 'عميل التسوية', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', phone: '+20100077' });
H.ins('offers', { code: 'OF-S1', client: 'CL-S1', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 61500, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
H.ins('operations', { code: 'OP-S1', offer: 'OF-S1', client: 'CL-S1', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: 61500, qty: 1, s_rate: 49500, calc: 'مقطوع', c_vat: 'نعم' });
if (D.bump) D.bump();
// ١) المرجع — وضع الوعاء «الإجمالي» (الافتراضي)
const a = S.settle('OP-S1', { by: 'tester' });
assert.strictEqual(r2(a.price), 61500, 'السعر ٦١٥٠٠');
assert.strictEqual(r2(a.truck), 49500, 'العربية ٤٩٥٠٠ بالظبط — الفعلي ' + a.truck);
assert.strictEqual(r2(a.agent), 1230, 'الوكيل ١٢٣٠');
assert.strictEqual(r2(a.diesel), 10770, 'ديزل ١٠٧٧٠');
assert.strictEqual(r2(a.admin), 1845, 'الإداري ١٨٤٥');
assert.strictEqual(r2(a.subtotal), 63345, 'قبل الضريبة ٦٣٣٤٥');
assert.strictEqual(r2(a.vat), 8868.30, 'الضريبة ٨٨٦٨٫٣٠');
assert.strictEqual(r2(a.total), 72213.30, 'الإجمالي ٧٢٢١٣٫٣٠');
assert.strictEqual(a.check, true, 'القفل: الأنصبة = P والفاتورة = قبل الضريبة + ضريبة');
assert.deepStrictEqual(a.warnings, [], 'المرجع: مفيش تحذير (١٢٦١٥ = ٢٠٫٥٪)');
// ٢) الوعاء «عمولة»: الضريبة على نصيب ديزل
const b = S.settle('OP-S1', { vatBaseMode: 'commission', by: 'tester' });
assert.strictEqual(r2(b.vat_base), 10770, 'وعاء «عمولة» = ١٠٧٧٠');
assert.strictEqual(r2(b.vat), 1507.80, 'الضريبة ١٥٠٧٫٨٠ — الفعلي ' + b.vat);
assert.strictEqual(r2(b.total), 64852.80, 'الإجمالي ٦٤٨٥٢٫٨٠ — الفعلي ' + b.total);
assert.strictEqual(r2(b.subtotal), 63345, 'قبل الضريبة نفسه في الحالتين');
// ٣) البوليصة الورقية: بند مستقل ٢٥٠ لما العميل يطلبها بس
const c0 = S.settle('OP-S1', { by: 'tester' });
assert.strictEqual(r2(c0.paper_bol_fee), 0, 'مش طالبها ⇒ ٠');
// طلب البوليصة بيتسجل كتجاوز على النقلة (المصدر الوحيد bolfee) — مفيش عمود paper_bol في السكيما
require('../bolfee').setOverride('OP-S1', 250, 'العميل طلب البوليصة الورقية', { username: 'tester' }); if (D.bump) D.bump();
const c1 = S.settle('OP-S1', { by: 'tester' });
assert.strictEqual(r2(c1.paper_bol_fee), 250, 'طالبها ⇒ ٢٥٠ من الإعدادات — الفعلي ' + c1.paper_bol_fee);
assert.strictEqual(r2(c1.subtotal), 63595, 'قبل الضريبة ٦٣٥٩٥ — الفعلي ' + c1.subtotal);
assert.strictEqual(r2(c1.total), 72498.30, 'الإجمالي ٧٢٤٩٨٫٣٠ — الفعلي ' + c1.total);
// ٤) تحذير الحد الأدنى: (الإداري + الباقي) < ٨٪ × P
require('../bolfee').clearOverride('OP-S1', { username: 'tester' });
D.db.prepare("UPDATE operations SET s_rate=58000 WHERE code='OP-S1'").run(); if (D.bump) D.bump();
const d = S.settle('OP-S1', { by: 'owner_test' });
assert.strictEqual(r2(d.diesel), 2270, 'الباقي ٢٢٧٠ — الفعلي ' + d.diesel);
assert.strictEqual(d.warnings.length, 1, 'تحذير واحد — الفعلي ' + d.warnings.length);
assert.strictEqual(d.warnings[0].code, 'DIESEL_BELOW_MIN', 'كود التحذير');
assert.strictEqual(r2(d.warnings[0].dizel_take), 4115, 'النصيب المحسوب ٢٢٧٠ + ١٨٤٥ = ٤١١٥');
assert.strictEqual(d.check, true, 'الطلب بيكمل — الأنصبة لسه = P');
console.log('UJ-SETTLE-SINGLE-SOURCE PASS ' + JSON.stringify({ ref: { truck: 49500, agent: 1230, diesel: 10770, admin: 1845, subtotal: 63345, vat: 8868.30, total: 72213.30 }, commission_base: { base: 10770, vat: 1507.80, total: 64852.80 }, paper_bol: { fee: 250, total: 72498.30 }, min_diesel: d.warnings[0] }));
H.done(null, { pass: 22 });
