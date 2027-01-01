'use strict';
// OFFER-BASIS (قرار محمد ٢٥٧٨٩٦٤٤٤ · ٢٦ ديسمبر ٢٠٢٦): أساس السعر بيتشتق من وحدة الحساب لحظة ما السعر يتحدد.
// طن ⇒ للطن · بالتة ⇒ للبالتة · عربية ⇒ للنقلة. مفيش افتراضي ومفيش عمود جديد.
// الوحدة الفاضية أو كيلو/متر/م3/لتر مع سعر ⇒ العرض يقف برسالة. الطلب من غير سعر بيعدّي.
// الفحص بيمشي على راوت الستاف الحقيقي PUT /api/offers/:code (نفس prepare اللي الـ٤ مسارات بتنادي عليها).
const H = require('./_evharness').boot('offerbasis');

const CL = H.D.insert('parties', { name: 'عميل أساس السعر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 100000, is_test: 1 }, 'test');
const mkOffer = () => H.D.insert('offers', { date: '2026-12-26', client: CL, from_place: 'أ', to_place: 'ب', tons: 10, status: 'جديد', deliver_by: '2026-12-30', pay_terms: 'immediate', is_test: 0 }, 'test');   // OFFER-BASIS-404: كان is_test:1 والراوتر بيخفي صفوف الاختبار ⇒ ٤٠٤ «غير موجود» على صف موجود. الطلب بيتعمل بـis_test:0 عشان الفحص يقيس البوابة مش الفلتر.

(async () => {
  const adm = H.user('qa-offer-adm', 'admin');
  const ck = H.sess(adm);
  const put = async (body) => { const c = mkOffer(); return H.call('PUT', '/api/offers/' + c, { cookie: ck, body }); };

  // ١) الوحدة الفاضية + سعر ⇒ توقف
  const r0 = await put({ price: 1000 });
  H.ok('OFFER-BASIS · من غير وحدة + سعر ⇒ ٤٠٠', r0.status === 400 && /حدد وحدة الحساب/.test(String(r0.body)), r0.status + ' ' + String(r0.body).slice(0, 140));

  // ٢) وحدات بلا أساس سعر + سعر ⇒ توقف
  for (const u of ['كيلو', 'متر مكعب', 'متر طولي', 'عدد']) {   // أسماء من قايمة meta.js:108 — «متر/م3/لتر» مش في القايمة فالسيرفر بيرفضها من التحقق قبل بوابة الأساس
    const r = await put({ price: 1000, unit: u });
    H.ok('OFFER-BASIS · الوحدة «' + u + '» مع سعر ⇒ ٤٠٠', r.status === 400 && /مالهاش أساس سعر/.test(String(r.body)), r.status + ' ' + String(r.body).slice(0, 140));
  }

  // ٣) الوحدات اللي ليها أساس ⇒ بتعدّي والسعر اتسجل
  for (const u of ['طن', 'بالتة', 'عربية']) {
    const r = await put({ price: 1000, unit: u });
    H.ok('OFFER-BASIS · الوحدة «' + u + '» بتعدّي', r.status === 200, r.status + ' ' + String(r.body).slice(0, 140));
  }

  // ٤) من غير سعر ⇒ بيعدّي (طلب العميل قبل التسعير)
  const r1 = await put({ notes: 'طلب من غير سعر' });
  H.ok('OFFER-BASIS · من غير سعر ⇒ بيعدّي', r1.status === 200, r1.status + ' ' + String(r1.body).slice(0, 140));

  // ٥) القايمة والأساس من الإعدادات: كيلو أساسه للطن ⇒ بيعدّي وبيرجع السعر × الطن
  H.D.setSetting('price_units', { 'طن': 'للطن', 'بالتة': 'للبالتة', 'عربية': 'للنقلة', 'كيلو': 'للطن', 'متر مكعب': null, 'متر طولي': null, 'عدد': null });
  const r5 = await put({ price: 1000, unit: 'كيلو' });
  H.ok('OFFER-BASIS · بعد ما الإعداد خلّى «كيلو» للطن ⇒ بيعدّي', r5.status === 200, r5.status + ' ' + String(r5.body).slice(0, 140));
  const PL2 = require('../pricelayer');
  H.ok('OFFER-BASIS · الأساس من الإعدادات: كيلو = ١٠٠٠ × ١٠', PL2.normalizePrice({ price: 1000, tons: 10, unit: 'كيلو' }) === 10000, PL2.normalizePrice({ price: 1000, tons: 10, unit: 'كيلو' }));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
