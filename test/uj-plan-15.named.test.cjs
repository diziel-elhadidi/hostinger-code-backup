'use strict';
// UJ-PLAN-15: تحويل الخطة لعقد بسعرها ومدتها
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-15');
(async () => {
  const a = await create();
  const r = await api('POST', '/' + a.id + '/contract', { duration: '٣ شهور' });
  const c = r.json && r.json.contract ? H.db.prepare('SELECT * FROM client_contracts WHERE id=?').get(r.json.contract) : null;
  N.ok(r.status === 200 && c && c.kind === 'fixed' && +c.price > 0 && c.duration === '٣ شهور', 'العقد اتعمل من الخطة', show(r));
  N.done();
})();
