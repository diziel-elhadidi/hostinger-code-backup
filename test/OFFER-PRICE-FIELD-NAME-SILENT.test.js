'use strict';
// OFFER-PRICE-FIELD-NAME-SILENT — بند: «حقل client_price بيرجع ٢٠٠ ويعدّل الوحدة ويسيب السعر فاضي —
// الحقل الصح اسمه price». المطلوب: ماينفعش يقبل حقل سعر مش معروف ويسيب السعر فاضي.
const N = require('./_named')('OFFER-PRICE-FIELD-NAME-SILENT');
const H = require('./_evharness').boot('offerprice');
(async () => {
  const ck = H.sess(H.user('qa-admin-op', 'admin'));
  const r = await H.call('POST', '/api/offers', { cookie: ck, body: { client: 'CL-OP-1', from_place: 'القاهرة', to_place: 'الجيزة', cargo: 'أسمنت', tons: 10, client_price: 5000 } });
  const stored = r.status === 200 || r.status === 201 ? H.D.db.prepare('SELECT price, client_price FROM offers ORDER BY id DESC LIMIT 1').get() : null;
  N.ok(r.status === 400, 'طلب عرض بسعر في حقل غلط (client_price) بيترفض برسالة (مش 200 ومش 403)', r.status + ' ' + String(r.body).slice(0, 160));
  N.ok(!stored || Number(stored.price || 0) > 0, 'لو الطلب اتقبل، السعر الحقيقي (price) متسجل', JSON.stringify(stored));
  N.done();
})();
