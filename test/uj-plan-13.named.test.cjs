'use strict';
// UJ-PLAN-13: مسح خطة غير مستخدمة، ورفض مسح المستخدمة
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-13');
(async () => {
  const a = await create(); const b = await create({ to_place: 'طنطا' });
  const d = await api('DELETE', '/' + b.id);
  N.ok(d.status === 200, 'الخطة غير المستخدمة اتمسحت', show(d));
  await api('POST', '/' + a.id + '/order', {});
  const d2 = await api('DELETE', '/' + a.id);
  N.ok(d2.status >= 400 && d2.status < 500, 'المستخدمة مرفوض مسحها', show(d2));
  N.done();
})();
