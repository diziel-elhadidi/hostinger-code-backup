'use strict';
// DEAD-EXPORT-OFFER-ALERT: طلب جديد من POST /api/offers (المسار العادي) لازم ينادي notifyNewOffer.
const N = require('./_named')('DEAD-EXPORT-OFFER-ALERT');
const calls = [];
N.stub('ops/offeralert', { notifyNewOffer: async (o) => { calls.push(o && o.code); return { ok: true }; }, text: () => '' });
const H = require('./_evharness').boot('offeralert-named');
(async () => {
  const cl = H.D.insert('parties', { name: 'عميل', type: 'عميل مباشر', status: 'نشط', client_class: 'فرد', national_id: '29001011234514', credit_limit: 1000000, is_test: 0 }, 'test');
  const ck = H.sess(H.user('boss', 'admin'));
  const r = await H.call('POST', '/api/offers', { cookie: ck, body: {
    client: N.codeOf(cl), from_place: 'القاهرة', to_place: 'طنطا', cargo: 'حديد', tons: 20, price: 3000, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'uninsured', status: 'جديد',
    weigh_tol: 0.003, date: new Date().toISOString().slice(0, 10), deliver_by: '2027-02-01', pay_terms: 'آجل بعدد أيام', credit_days: 30 } });
  await new Promise((z) => setTimeout(z, 300));
  N.ok(r.status === 200 || r.status === 201, 'الطلب اتسجل', r.status + ' ' + r.body.slice(0, 200));
  N.ok(calls.length >= 1, 'إنشاء الطلب نادى تنبيه غرفة التحكم (notifyNewOffer)', 'نداءات=' + calls.length);
  N.done();
})();
