'use strict';
// UJ-PLAN-10: قوالب جاهزة حسب نوع البضاعة
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-10');
(async () => {
  await create();
  const r = await api('GET', '');
  const t = (r.json && r.json.templates) || [];
  N.ok(t.length >= 5, 'فيه قوالب افتراضية', 'عدد=' + t.length);
  N.ok(t.some((x) => x.fields && x.fields.truck_type === 'تريلا مبردة'), 'قالب المبرد بيقترح تريلا مبردة', show(r));
  N.done();
})();
