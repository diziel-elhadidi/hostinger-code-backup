'use strict';
// UJ-PLAN-18.1: تصريح مطلوب من غير تاريخ أو منتهي بيتنبه
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-18.1');
(async () => {
  const a = await create({ permit_req: 'مطلوب تصريح نقل' });
  const r = await api('POST', '/' + a.id + '/risks', {});
  N.ok(((r.json && r.json.alerts) || []).some((x) => x.kind === 'تصريح' && /مفيش تاريخ/.test(x.text)), 'تحذير «مفيش تاريخ» للتصريح', show(r));
  N.done();
})();
