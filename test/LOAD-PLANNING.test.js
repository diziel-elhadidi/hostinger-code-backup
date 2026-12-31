'use strict';
// LOAD-PLANNING — تخطيط التحميل (٢٩ ديسمبر ٢٠٢٦): تجميع النقلات الجاهزة على بوابات بمواعيد وسعة،
//   الأهم ثم الأثقل ثم الأجهز، وكل نقلة مش لاقية مكان بتظهر في «مش متخططة» بسبب مكتوب. الدالة نقية — بتتقاس من غير قاعدة.
const LP = require('../loadplan');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// بوابة ٨:٠٠–١٢:٠٠ · سلوت ساعة · ٣٠ طن · عربية واحدة في السلوت
const dock = { code: 'D1', from: '08:00', to: '12:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 };
const slotCount = 4;

// ١) مفيش بوابات ⇒ كل النقلات «مش متخططة» بسبب NO_DOCKS
const noDocks = LP.planLoads({ trips: [{ code: 'OP-1', tons: 10 }] });
ok(noDocks.assignments.length === 0, '١) مفيش بوابات ⇒ صفر تخطيط', noDocks.assignments.length);
ok(noDocks.unscheduled.length === 1 && noDocks.unscheduled[0].reason === 'NO_DOCKS', '٢) السبب مكتوب NO_DOCKS', noDocks.unscheduled[0]);
ok(/بوابة/.test(noDocks.unscheduled[0].reason_ar) && /dock/i.test(noDocks.unscheduled[0].reason_en), '٣) السبب بالعربي والإنجليزي', noDocks.unscheduled[0].reason_ar);

// ٢) التخطيط الأساسي: ٣ نقلات على ٤ سلوت
const r = LP.planLoads({ date: '2026-12-31', docks: [dock], trips: [{ code: 'OP-A', tons: 10 }, { code: 'OP-B', tons: 12 }, { code: 'OP-C', tons: 8 }] });
ok(r.assignments.length === 3, '٤) التلاتة اتخططوا', r.assignments.length);
ok(r.assignments.every((a) => a.dock === 'D1'), '٥) كلهم على البوابة الصح');
ok(r.assignments[0].operation === 'OP-B', '٦) الأثقل الأول (١٢ طن)', r.assignments[0].operation);
ok(r.assignments.map((a) => a.slot_start).join(',') === '08:00,09:00,10:00', '٧) كل نقلة في سلوت لوحدها بالترتيب', r.assignments.map((a) => a.slot_start));
ok(r.totals.trips === 3 && r.totals.planned === 3 && r.totals.unplanned === 0, '٨) الإجماليات مضبوطة', r.totals);
ok(r.totals.tons === 30 && r.totals.capacity_tons === 120, '٩) الأطنان المستخدمة ٣٠ من سعة ١٢٠', [r.totals.tons, r.totals.capacity_tons]);

// ٣) الأهمية بتغلب الوزن
const pr = LP.planLoads({ docks: [dock], trips: [{ code: 'OP-LIGHT', tons: 5, priority: 9 }, { code: 'OP-HEAVY', tons: 25, priority: 0 }] });
ok(pr.assignments[0].operation === 'OP-LIGHT', '١٠) الأهم أولًا حتى لو أخف', pr.assignments.map((a) => a.operation));

// ٤) السعة بتخلص ⇒ NO_CAPACITY بسبب مكتوب
const over = LP.planLoads({ docks: [dock], trips: [1, 2, 3, 4, 5].map((i) => ({ code: 'OP-' + i, tons: 5 })) });
ok(over.assignments.length === slotCount, '١١) البوابة استوعبت ٤ سلوت بس', over.assignments.length);
ok(over.unscheduled.length === 1 && over.unscheduled[0].reason === 'NO_CAPACITY', '١٢) الخامسة «مش متخططة» بسبب NO_CAPACITY', over.unscheduled[0]);

// ٥) جاهزية بعد آخر ميعاد ⇒ AFTER_WINDOW
const late = LP.planLoads({ docks: [dock], trips: [{ code: 'OP-LATE', tons: 10, ready_at: '13:30' }] });
ok(late.assignments.length === 0 && late.unscheduled[0].reason === 'AFTER_WINDOW', '١٣) جاهزة بعد آخر ميعاد ⇒ AFTER_WINDOW', late.unscheduled[0]);

// ٦) الجاهزية بتمنع المواعيد اللي قبلها
const ready = LP.planLoads({ docks: [dock], trips: [{ code: 'OP-R', tons: 10, ready_at: '10:30' }] });
ok(ready.assignments.length === 1 && ready.assignments[0].slot_start === '11:00', '١٤) الجاهزية ١٠:٣٠ ⇒ أول ميعاد ١١:٠٠', ready.assignments[0]);

// ٧) نقلة من غير وزن ⇒ BAD_TRIP (مش بتتحسب)
const bad = LP.planLoads({ docks: [dock], trips: [{ code: 'OP-NOWEIGHT', tons: 0 }] });
ok(bad.assignments.length === 0 && bad.unscheduled[0].reason === 'BAD_TRIP', '١٥) بدون وزن ⇒ BAD_TRIP', bad.unscheduled[0]);

// ٨) تخصيص بوابة معيّنة
const two = [{ code: 'D1', from: '08:00', to: '10:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }, { code: 'D2', from: '08:00', to: '10:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }];
const pin = LP.planLoads({ docks: two, trips: [{ code: 'OP-PIN', tons: 10, dock: 'D2' }] });
ok(pin.assignments.length === 1 && pin.assignments[0].dock === 'D2', '١٦) النقلة المخصّصة بتروح بوابتها', pin.assignments[0]);

// ٩) الأدوات المساعدة
ok(LP.minutesOf('08:30') === 510 && LP.minutesOf('25:00') === null && LP.minutesOf('نص') === null, '١٧) minutesOf بتفهم الوقت وترفض الغلط', [LP.minutesOf('08:30'), LP.minutesOf('25:00')]);
ok(LP.hhmm(510) === '08:30' && LP.hhmm(1440) === '00:00', '١٨) hhmm بترجّع الوقت صح', [LP.hhmm(510), LP.hhmm(1440)]);

// ١٠) الخطة سجل مستقل — مفيش تعديل على النقلة (الدالة نقية: نفس المدخل = نفس المخرج، والمصفوفة الأصلية ما اتغيرتش)
const tripsIn = [{ code: 'OP-X', tons: 10 }];
const a1 = JSON.stringify(LP.planLoads({ docks: [dock], trips: tripsIn }));
const a2 = JSON.stringify(LP.planLoads({ docks: [dock], trips: tripsIn }));
ok(a1 === a2, '١٩) نفس المدخل ⇒ نفس الخطة (حتمية)', '');
ok(JSON.stringify(tripsIn) === '[{"code":"OP-X","tons":10}]', '٢٠) مدخل النقلات ما اتعدلش', JSON.stringify(tripsIn));

console.log('\nLOAD-PLANNING: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
