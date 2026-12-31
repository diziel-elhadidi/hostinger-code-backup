'use strict';
// UJ-PLAN-18.3: المواد الممنوعة (بنزين) الخطة بتترفض بيها
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-18.3');
(async () => {
  await create({ cargo: 'سيراميك' });
  const r = await api('POST', '', Object.assign({}, PLAN, { cargo: 'بنزين ٩٢' }));
  N.ok(r.status >= 400 && r.status < 500 && /بنزين|ممنوع|خطر/.test(r.body), 'خطة ببضاعة «بنزين» بتترفض', show(r));
  N.done();
})();
