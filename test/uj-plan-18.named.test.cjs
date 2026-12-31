'use strict';
// UJ-PLAN-18: تنبيهات المخاطر (حمولة زيادة وتصريح منتهي) بتظهر مع الخطة
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-18');
(async () => {
  const a = await create({ truck_type: 'جامبو', tons: 20, permit_req: 'مطلوب تصريح ميناء', permit_exp: '2026-12-01' });
  const r = await api('POST', '/' + a.id + '/risks', {});
  const k = ((r.json && r.json.alerts) || []).map((x) => x.kind);
  N.ok(k.includes('حمولة') && k.includes('تصريح'), 'تنبيه حمولة وتنبيه تصريح', show(r));
  N.done();
})();
