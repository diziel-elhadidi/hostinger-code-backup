'use strict';
// UJ-PLAN-8: الخطة اللي موعدها بعد ٣ أيام بتدخل تنبيهات النهاردة
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-8');
(async () => {
  const a = await create({ frequency: 'كل أسبوع', next_date: '2026-12-23' });
  const TP = N.req('transportplans').get();
  const due = TP.reminders('2026-12-20');
  N.ok(due.length === 1 && due[0].plan === a.id && due[0].days_left === 3, 'تنبيه موعد بعد ٣ أيام', due);
  N.done();
})();
