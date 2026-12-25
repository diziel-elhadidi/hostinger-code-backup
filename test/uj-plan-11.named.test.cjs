'use strict';
// UJ-PLAN-11: نسخ الخطة وتعديل النسخة من غير ما الأصل يتغير
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-11');
(async () => {
  const a = await create();
  const cp = await api('POST', '/' + a.id + '/copy', {});
  N.ok(cp.status === 200 && cp.json.id !== a.id && cp.json.locked === false, 'النسخ شغال والنسخة مفتوحة', show(cp));
  const up = await api('PUT', '/' + (cp.json && cp.json.id), { tons: 25 });
  const orig = await api('GET', '/' + a.id);
  N.ok(up.status === 200 && up.json.tons === 25 && orig.json.tons === 20, 'تعديل النسخة مالمسش الأصل', show(up));
  N.done();
})();
