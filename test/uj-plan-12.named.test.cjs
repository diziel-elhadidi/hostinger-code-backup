'use strict';
// UJ-PLAN-12: الخطة المستخدمة بتتقفل، والخطة غير المستخدمة بتتمسح بـDELETE من غير جسم
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-12');
(async () => {
  const a = await create();
  const o = await api('POST', '/' + a.id + '/order', {});
  const up = await api('PUT', '/' + a.id, { tons: 30 });
  N.ok(o.status === 200 && up.status >= 400, 'تعديل الخطة المستخدمة بيترفض', show(up));
  const b = await create({ to_place: 'طنطا' });
  const d = await api('DELETE', '/' + b.id);
  N.ok(d.status === 200, 'مسح الخطة غير المستخدمة (DELETE من غير جسم)', show(d));
  N.done();
})();
