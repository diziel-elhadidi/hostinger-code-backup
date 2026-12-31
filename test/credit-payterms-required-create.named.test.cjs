'use strict';
// CREDIT-PAYTERMS-REQUIRED-CREATE — قرار محمد ٢٦ ديسمبر ٢٠٢٦: طريقة السداد إجبارية في إنشاء الطلب.
//   (أ) الواجهة: الفورم السريع «+ طلب» بقى فيه قائمة ميعاد الدفع (كاش / عند التسليم / آجل) من غير
//       قيمة افتراضية، ومفيش إرسال قبل الاختيار. والفورم العام (offers/new) بيرفض الإنشاء من غيرها.
//   (ب) السيرفر: نفس الطلب من غير طريقة سداد = مرفوض على عميل حده صفر، والكاش بيعدّي، والآجل مرفوض.
//
// على cde531b8 (قبل تعديل الواجهة): فحوص (أ) حمرا — الفورم السريع ماكانش فيه الحقل خالص.
//   node test/credit-payterms-required-create.named.test.cjs
const N = require('./_named')('CREDIT-PAYTERMS-REQUIRED-CREATE');
const H = require('./_evharness').boot('named-payterms');
(async () => {
  // ---------- (أ) الواجهة ----------
  const APP = N.read('public/app.js');
  N.ok(/PAY_TERMS_OPTS = \[\['', '— اختار —'\]/.test(APP), 'قايمة ميعاد الدفع بتبدأ بفاضي (مفيش قيمة افتراضية)', '');
  N.ok(/fld\('pay_terms', \(\) => \(w\.pay_terms = payTermsSel\(''\)\)\)/.test(APP), 'الفورم السريع «+ طلب» فيه حقل pay_terms', '');
  N.ok(/مفيش طلب من غير طريقة سداد/.test(APP), 'الفورم السريع بيرفض الإرسال من غير اختيار (رسالة صريحة)', '');
  N.ok(/key === 'offers' && creating && !String\(body\.pay_terms \|\| ''\)\.trim\(\)/.test(APP), 'الفورم العام بيرفض إنشاء طلب من غير pay_terms', '');
  N.ok(/key === 'offers' && f\.k === 'pay_terms'\) \{ w = payTermsSel\(val\)/.test(APP), 'حقل pay_terms في الفورم العام بقى قائمة اختيار مش نص حر', '');

  // ---------- (ب) السيرفر ----------
  H.ins('parties', { code: 'CZ-PT', name: 'عميل ائتمانه صفر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
  const ck = H.sess(H.user('named_payterms_boss', 'admin'));
  const base = { client: 'CZ-PT', from_place: 'القاهرة', to_place: 'طنطا', truck_type: 'تريلا', cargo: 'حديد', trucks_needed: 1, tons: 20,
    calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'uninsured', deliver_by: '2027-12-30', weigh_tol: 0.003, status: 'جديد', date: '2026-12-20' };

  const r1 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, base, { price: 6000 }) });
  // قرار محمد ٣٠ ديسمبر ٢٠٢٦: «شرط الدفع غير المحدد = كاش» ⇒ بيعدّي (شاهد: credit-gate-cash-1230 بند ٥)
  N.ok(r1.status === 200, 'سيرفر: طلب من غير طريقة سداد = كاش ⇒ بيعدّي (قرار ٣٠ ديسمبر)', r1.status + ' ' + r1.body.slice(0, 170));

  const r2 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, base, { price: 6000, pay_terms: 'on_delivery' }) });
  N.ok(r2.status === 200, 'سيرفر: نفس الطلب بـ«عند التسليم» = بيعدي', r2.status + ' ' + r2.body.slice(0, 170));

  const r3 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, base, { price: 6000, pay_terms: 'credit' }) });
  N.ok(r3.status === 400 && /الجدارة الائتمانية|الحد الائتماني/.test(r3.body), 'سيرفر: نفس الطلب بـ«آجل» على عميل حده صفر = مرفوض', r3.status + ' ' + r3.body.slice(0, 170));

  const r4 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, base, { price: 6000, pay_terms: 'advance' }) });
  N.ok(r4.status === 200, 'سيرفر: «مقدم» بيعدّي زي الكاش', r4.status + ' ' + r4.body.slice(0, 170));

  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.stack) || e)); N.done(); });
