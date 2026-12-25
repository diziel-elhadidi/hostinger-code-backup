'use strict';
// OFFER-BASIS (قرار محمد ٢٥٧٨٩٦٤٤٤ · ٢٦ ديسمبر ٢٠٢٦): أساس السعر بيتشتق من وحدة الحساب لحظة ما السعر يتحدد.
// طن ⇒ للطن · بالتة ⇒ للبالتة · عربية ⇒ للنقلة. مفيش افتراضي ومفيش عمود جديد.
// الوحدة الفاضية أو كيلو/متر/م3/لتر مع سعر ⇒ العرض يقف برسالة. الطلب من غير سعر بيعدّي.
// الفحص بيمشي على راوت الستاف الحقيقي PUT /api/offers/:code (نفس prepare اللي الـ٤ مسارات بتنادي عليها).
const H = require('./_evharness').boot('offerbasis');

const CL = H.D.insert('parties', { name: 'عميل أساس السعر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 100000, is_test: 1 }, 'test');
const mkOffer = () => H.D.insert('offers', { date: '2026-12-26', client: CL, from_place: 'أ', to_place: 'ب', tons: 10, status: 'جديد', deliver_by: '2026-12-30', pay_terms: 'immediate', is_test: 1 }, 'test');

(async () => {
  const adm = H.user('qa-offer-adm', 'admin');
  const ck = H.sess(adm);
  const put = async (body) => { const c = mkOffer(); return H.call('PUT', '/api/offers/' + c, { cookie: ck, body }); };

  // ١) الوحدة الفاضية + سعر ⇒ توقف
  const r0 = await put({ price: 1000 });
  H.ok('OFFER-BASIS · من غير وحدة + سعر ⇒ ٤٠٠', r0.status === 400 && /حدد وحدة الحساب/.test(String(r0.body)), r0.status + ' ' + String(r0.body).slice(0, 140));

  // ٢) وحدات بلا أساس سعر + سعر ⇒ توقف
  for (const u of ['كيلو', 'متر', 'م3', 'لتر']) {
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

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
