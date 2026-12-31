'use strict';
// UJ-PLAN-9: التوليد الدوري بيعمل نسخة للموعد اللي فات ومابيكررهاش
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-9');
(async () => {
  await create({ frequency: 'كل أسبوع', next_date: '2026-12-18' });
  const g = await api('POST', '/generate', { today: '2026-12-20' });
  N.ok(g.status === 200 && g.json.generated && g.json.generated.length === 1, 'اتولدت نسخة واحدة', show(g));
  const again = await api('POST', '/generate', { today: '2026-12-20' });
  N.ok(again.json && again.json.generated && again.json.generated.length === 0, 'تشغيل تاني مابيكررش', show(again));
  N.done();
})();
