'use strict';
// UJ-PLAN-15: تحويل الخطة لعقد بسعرها ومدتها
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-15');
(async () => {
  const a = await create();
  // ٣١ ديسمبر ٢٠٢٦: العقد بسعر ثابت بقى مرفوض من غير سعر (transportplans.js:481) — والخطة
  //   هنا مش متسعّرة (est_price فاضي)، فالسعر بيتبعت مع الطلب زي ما الشاشة بتعمل.
  const r = await api('POST', '/' + a.id + '/contract', { duration: '٣ شهور', price: 45000 });
  const c = r.json && r.json.contract ? H.db.prepare('SELECT * FROM client_contracts WHERE id=?').get(r.json.contract) : null;
  N.ok(r.status === 200 && c && c.kind === 'fixed' && +c.price > 0 && c.duration === '٣ شهور', 'العقد اتعمل من الخطة', show(r));
  N.done();
})();
