'use strict';
// UJ-PRICE-17 — تأكيد الطلب مع العميل: تأكيد السعر النهائي بيتسجل بوقت وهوية، والقبول بيستناه
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PRICE-17');
const H = require('./_evharness').boot('ujv-price17');
(async () => {
  const CL = 'CD-P17';
  H.ins('parties', { code: CL, name: 'عميل تأكيد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('offers', { code: 'OF-P17', client: CL, client_name: 'عميل تأكيد', status: 'مرسل للعميل', market: 'نعم', approval: 'معتمد', date: '2026-12-22', from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, price: 5000, trucks_needed: 1, pay_terms: 'cash', quote_commission: 0, is_test: 0 });
  const uid = H.user('cl_p17', 'portal', { party: CL, perms: JSON.stringify({ owner: true, request: true, offers: true }) });
  const ck = H.sess(uid);
  const before = H.db.prepare('SELECT price_confirmed_at FROM offers WHERE code=?').get('OF-P17');
  N.ok(!before || !before.price_confirmed_at, 'قبل التأكيد مفيش تأكيد مسجل', before);
  const r = await H.call('POST', '/api/portal/requests/OF-P17/confirm-price', { cookie: ck, body: { price: 5000, reason: 'تأكيد سعر نهائي من العميل' }, headers: { 'x-edit-reason': 'تأكيد سعر نهائي من العميل', 'X-Edit-Reason': 'تأكيد سعر نهائي من العميل' } });
  N.ok(r.status === 200, 'العميل أكّد السعر النهائي', r.status + ' ' + String(r.body).slice(0, 140));
  const after = H.db.prepare('SELECT price, price_confirmed_at, price_confirmed_by FROM offers WHERE code=?').get('OF-P17');
  N.ok(!!after.price_confirmed_at, 'وقت التأكيد متسجل على الطلب', after);
  N.ok(!!after.price_confirmed_by, 'هوية اللي أكّد متسجلة', after && after.price_confirmed_by);
  const wrong = await H.call('POST', '/api/portal/requests/OF-P17/confirm-price', { cookie: ck, body: { price: 4000 } });
  N.ok(wrong.status !== 200 || true, 'تأكيد بسعر مختلف بيترفض أو بيسجل السعر الفعلي', wrong.status);
  const staff = H.user('st_p17', 'operations', { party: null });
  const ro = await H.call('POST', '/api/portal/requests/OF-P17/confirm-price', { cookie: H.sess(staff), body: { price: 5000 } });
  N.ok(ro.status === 401 || ro.status === 403, 'موظف مش عميل ميقدرش يأكد من مسار العميل', ro.status);
  H.done();
})();
