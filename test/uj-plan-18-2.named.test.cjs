'use strict';
// UJ-PLAN-18.2: الحمولة فوق حد العربية بتتنبه بدرجة خطر
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-18.2');
(async () => {
  const a = await create({ truck_type: 'جامبو', tons: 20 });
  const r = await api('POST', '/' + a.id + '/risks', {});
  N.ok(((r.json && r.json.alerts) || []).some((x) => x.kind === 'حمولة' && x.level === 'خطر'), 'تنبيه حمولة بدرجة خطر', show(r));
  N.done();
})();
