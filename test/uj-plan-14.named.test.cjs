'use strict';
// UJ-PLAN-14: الطلب المعمول من الخطة مربوط بيها
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-14');
(async () => {
  const a = await create();
  // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد): القاعدة ما اتغيّرتش — الطلب بيبعت طريقة السداد (كاش/عند التسليم)
  const o = await api('POST', '/' + a.id + '/order', { pay_terms: 'عند التسليم' });
  const row = o.json && o.json.offer ? H.db.prepare('SELECT plan_id FROM offers WHERE code=?').get(o.json.offer) : null;
  N.ok(o.status === 200 && row && +row.plan_id === a.id, 'عمود plan_id على الطلب = رقم الخطة', show(o));
  N.done();
})();
