'use strict';
const assert = require('node:assert');
const DC = require('./delaycomp.js');

// (١) ميعاد ٢٠ ديسمبر، تسليم ٢٤ ديسمبر ⇒ ٤ أيام تأخير
assert.strictEqual(DC.daysLate('2026-12-20', '2026-12-24'), 4);
assert.strictEqual(DC.daysLate('2026-12-20', '2026-12-20'), 0);
assert.strictEqual(DC.daysLate('2026-12-20', '2026-12-18'), 0, 'بدري = صفر تأخير');

// (٢) مطفّي افتراضيًا (rate = 0) ⇒ صفر تعويض ومفيش تغيير في الفلوس
let r = DC.compute({ deliver_by: '2026-12-20', delivery_date: '2026-12-24' }, {});
assert.strictEqual(r.days_late, 4);
assert.strictEqual(r.amount, 0);
assert.strictEqual(r.enabled, false);
assert.ok(/مطفّي/.test(r.reason));

// (٣) سعر ٥٠٠/يوم ومهلة يومين ⇒ ٢ يوم × ٥٠٠ = ١٠٠٠
r = DC.compute({ deliver_by: '2026-12-20', delivery_date: '2026-12-24' }, { delay_comp_per_day: 500, delay_comp_grace_days: 2 });
assert.strictEqual(r.chargeable_days, 2);
assert.strictEqual(r.amount, 1000);

// (٤) داخل المهلة ⇒ صفر
r = DC.compute({ deliver_by: '2026-12-20', delivery_date: '2026-12-21' }, { delay_comp_per_day: 500, delay_comp_grace_days: 2 });
assert.strictEqual(r.amount, 0);
assert.ok(/داخل المهلة/.test(r.reason));

// (٥) السقف بيقفل التعويض
r = DC.compute({ deliver_by: '2026-12-01', delivery_date: '2026-12-21' }, { delay_comp_per_day: 1000, delay_comp_grace_days: 0, delay_comp_cap: 15000 });
assert.strictEqual(r.days_late, 20);
assert.strictEqual(r.amount, 15000, '٢٠ يوم × ١٠٠٠ = ٢٠٠٠٠ ⇒ يتقفل على ١٥٠٠٠');
assert.ok(/السقف/.test(r.reason));

// (٦) ميعاد ناقص ⇒ صفر مع سبب واضح
r = DC.compute({ delivery_date: '2026-12-24' }, { delay_comp_per_day: 500 });
assert.strictEqual(r.amount, 0);
assert.ok(/مش مسجل/.test(r.reason));

console.log('✓ UJ-CP-8: أيام التأخير/مطفّي/مهلة/سقف/ميعاد ناقص — كل الحالات عدّت');
