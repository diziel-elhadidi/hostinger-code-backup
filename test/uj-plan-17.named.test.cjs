'use strict';
// UJ-PLAN-17: اقتراح نوع وعدد العربيات من الحمولة
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-17');
(async () => {
  await create();
  const r = await api('POST', '/suggest', { tons: 70 });
  N.ok(r.status === 200 && r.json.trucks >= 2 && r.json.truck_type, '٧٠ طن → أكتر من عربية بنوع مقترح', show(r));
  N.done();
})();
