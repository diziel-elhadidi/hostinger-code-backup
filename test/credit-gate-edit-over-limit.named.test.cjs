'use strict';
// CREDIT-GATE-EDIT-OVER-LIMIT — بوابة الائتمان على **تعديل** طلب موجود، مش على الإنشاء بس.
//   ١) الافتراضي «منع» (قرار محمد ٢٥ ديسمبر ٢٠٢٦ ٥:١٢ م: «منع فوق الحد») — مش تحذير.
//   ٢) رفع سعر طلب موجود فوق حد العميل (٤٩٠٠ ← ٥٠١٠) بيترفض، والسعر ما بيتغيّرش في القاعدة.
//   ٣) نفس الحفظ تحت الحد بيعدّي — البوابة على الحقول، مش على الحفظ كله.
//   ٤) ائتمان صفر = بوابة مقفولة (قرار محمد ٢٨ ديسمبر: الافتراضي صفر ائتمان ⇒ مفيش آجل).
//      نفس الرفع على عميل ائتمانه صفر بيترفض بحد ائتماني صفر — والمسار الصح ليه عربون/كاش مش آجل.
//   ٥) نفس البوابة على الحقول زي الإنشاء (نفس الرسالة «الحد الائتماني»).
//
// على HEAD قبل الإصلاح: (١) بيفشل (الافتراضي warn) و(٢) بيفشل (PUT بيرجع ٢٠٠ والسعر بيتغيّر).
//   node test/credit-gate-edit-over-limit.named.test.cjs
const N = require('./_named')('CREDIT-GATE-EDIT-OVER-LIMIT');
const H = require('./_evharness').boot('named-credit-edit');
(async () => {
  const CG = require('../credit-gate');
  N.ok(CG.mode() === 'block', 'الوضع الافتراضي منع (block) مش تحذير', CG.mode());

  H.ins('parties', { code: 'CE-1', name: 'عميل بحد ٥٠٠٠', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 5000, is_test: 0 });
  H.ins('parties', { code: 'CE-0', name: 'عميل ائتمانه صفر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
  const ck = H.sess(H.user('named_edit_boss', 'admin'));
  const base = { from_place: 'القاهرة', to_place: 'طنطا', truck_type: 'تريلا', cargo: 'حديد', trucks_needed: 1, tons: 20,
    calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'uninsured', pay_terms: 'آجل بعدد أيام', credit_days: 30,
    deliver_by: '2027-12-30', weigh_tol: 0.003, status: 'جديد', date: '2026-12-20' };
  const offer = N.codeOf(H.D.insert('offers', Object.assign({}, base, { client: 'CE-1', price: 4900, is_test: 0 }), 'test'));
  const offer0 = N.codeOf(H.D.insert('offers', Object.assign({}, base, { client: 'CE-0', price: 5000, is_test: 0 }), 'test'));
  H.D.bump();

  // ٣١ ديسمبر ٢٠٢٦: بوابة التوزيع/الوثائق (orderflow.assertPricing) بتمنع تعديل سعر عرض مش موزّع.
  // الأدمن ليه تجاوز بسبب مكتوب (docs_override_reason) — بنستخدمه عشان الفحص يقيس بوابة **الائتمان** نفسها.
  const r = await H.call('PUT', '/api/offers/' + offer, { cookie: ck, body: { price: 5010, price_reason: 'مراجعة سعر', docs_override_reason: 'مراجعة سعر من الأدمن' } });
  N.ok(r.status === 400 && /(?:الحد|الجدارة) الائتمانية/.test(r.body), 'رفع سعر طلب موجود فوق الحد بيترفض «الحد الائتماني»', r.status + ' ' + r.body.slice(0, 170));
  const row = H.db.prepare('SELECT price FROM offers WHERE code=?').get(offer);
  N.ok(row && Number(row.price) === 4900, 'السعر ما اتغيّرش في القاعدة (لسه ٤٩٠٠)', JSON.stringify(row));

  const r2 = await H.call('PUT', '/api/offers/' + offer, { cookie: ck, body: { price: 4950, price_reason: 'مراجعة سعر', docs_override_reason: 'مراجعة سعر من الأدمن' } });
  N.ok(r2.status === 200, 'نفس الحفظ تحت الحد (٤٩٥٠) بيعدّي', r2.status + ' ' + r2.body.slice(0, 170));

  const r3 = await H.call('PUT', '/api/offers/' + offer0, { cookie: ck, body: { price: 5100, price_reason: 'مراجعة سعر', docs_override_reason: 'مراجعة سعر من الأدمن' } });
  N.ok(r3.status === 400 && /(?:الحد|الجدارة) الائتمانية/.test(r3.body) && /صفر/.test(r3.body), 'عميل ائتمانه صفر: رفع السعر لـ٥١٠٠ بيترفض بحد ائتماني صفر', r3.status + ' ' + r3.body.slice(0, 170));

  N.done();
})();
