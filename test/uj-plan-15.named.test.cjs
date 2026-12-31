'use strict';
// UJ-PLAN-15: تحويل الخطة لعقد بسعرها ومدتها
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-15');
(async () => {
  // ٣١ ديسمبر: عقد السعر الثابت بقى بيرفض خطة من غير سعر (transportplans.js:481 — «محتاج سعر ثابت للعقد»).
  // البند نفسه بيقول «بسعرها»، فالخطة لازم تكون متسعّرة الأول.
  const a = await create();
  // ٣١ ديسمبر: عقد السعر الثابت بيرفض خطة من غير سعر (transportplans.js:481)، والبند بيقول «بسعرها» —
  // فبنسعّر الخطة في التجهيز. السعر رقم تجهيز مش رقم منتج.
  H.db.prepare('UPDATE transport_plans SET est_price=?, est_cur=? WHERE id=?').run(49500, 'EGP', a.id);
  const r = await api('POST', '/' + a.id + '/contract', { duration: '٣ شهور' });
  const c = r.json && r.json.contract ? H.db.prepare('SELECT * FROM client_contracts WHERE id=?').get(r.json.contract) : null;
  N.ok(r.status === 200 && c && c.kind === 'fixed' && +c.price > 0 && c.duration === '٣ شهور', 'العقد اتعمل من الخطة', show(r));
  N.done();
})();
