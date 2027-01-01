'use strict';
// test/unload-plan-1229.test.js — UNLOAD-PLAN-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: تخطيط التفريغ على وقت الوصول المتوقع، والمتأخر عن مواعيد المستقبِل يتقال صريح.
const U = require('../unloadplan');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

(function eta() {
  const late = U.etaOf({ load_end_at: '18:00', transit_hours: 8 });
  ok('تحميل ٦ مساءً + ٨ ساعات طريق = وصول ٢ بعد نص الليل', late && late.minutes === 120 && late.dayOffset === 1, late);
  const sameDay = U.etaOf({ load_end_at: '08:00', transit_hours: 5 });
  ok('تحميل ٨ الصبح + ٥ ساعات = ١ الضهر نفس اليوم', sameDay && sameDay.minutes === 780 && sameDay.dayOffset === 0, sameDay);
  ok('من غير زمن طريق مفيش وصول (مش صفر)', U.etaOf({ load_end_at: '08:00' }) === null, U.etaOf({ load_end_at: '08:00' }));
  ok('من غير وقت تحميل مفيش وصول', U.etaOf({ transit_hours: 3 }) === null, null);
})();

(function dates() {
  ok('يوم بعد ٢٩ ديسمبر = ٣٠', U.addDays('2026-12-29', 1) === '2026-12-30', U.addDays('2026-12-29', 1));
  ok('يوم بعد ٣١ ديسمبر = ١ يناير', U.addDays('2026-12-31', 1) === '2027-01-01', U.addDays('2026-12-31', 1));
})();

const receivers = [{ code: 'R1', from: '09:00', to: '17:00', slot_minutes: 60, max_tons: 25, max_trucks: 1 }];

(function onTime() {
  const plan = U.planUnloads({
    date: '2026-12-29', receivers,
    trips: [{ code: 'OP-1', tons: 10, receiver: 'R1', load_end_at: '08:00', transit_hours: 5 }],
  });
  ok('الوصول ١٣:٠٠ بياخد موعد ١٣:٠٠', plan.assignments.length === 1 && plan.assignments[0].slot_start === '13:00', plan.assignments);
  ok('النقلة في الميعاد مش متأخرة', plan.assignments[0].late === false && plan.assignments[0].state_ar === 'في الميعاد', plan.assignments[0]);
  ok('الوصول المتوقع مكتوب على الخطة', plan.assignments[0].eta === '13:00', plan.assignments[0].eta);
})();

(function lateArrival() {
  const plan = U.planUnloads({
    date: '2026-12-29', receivers,
    trips: [{ code: 'OP-2', tons: 10, receiver: 'R1', load_end_at: '12:00', transit_hours: 6 }],
  });
  ok('الوصول ١٨:٠٠ بعد آخر ميعاد = اليوم اللي بعده', plan.assignments[0].day === '2026-12-30', plan.assignments[0]);
  ok('ومتعلّم متأخر', plan.assignments[0].late === true && plan.assignments[0].state_en === 'Late', plan.assignments[0]);
  ok('عدد المتأخرات محسوب', plan.totals.late === 1, plan.totals);
})();

(function capacity() {
  const plan = U.planUnloads({
    date: '2026-12-29', receivers,
    trips: [
      { code: 'A', tons: 20, receiver: 'R1', load_end_at: '08:00', transit_hours: 1 },
      { code: 'B', tons: 20, receiver: 'R1', load_end_at: '08:00', transit_hours: 1 },
      { code: 'C', tons: 20, receiver: 'R1', load_end_at: '08:00', transit_hours: 1 },
    ],
  });
  ok('سعة الموعد ٢٥ طن: نقلتين بس في موعد ٠٩:٠٠', plan.assignments.filter((a) => a.slot_start === '09:00').length === 1, plan.assignments);
  ok('مفيش تجاوز للسعة في أي موعد', plan.assignments.every((a) => a.tons <= 25), plan.assignments);
})();

(function unknowns() {
  const plan = U.planUnloads({
    date: '2026-12-29', receivers,
    trips: [
      { code: 'NO-TRANSIT', tons: 10, receiver: 'R1', load_end_at: '08:00' },
      { code: 'NO-RECEIVER', tons: 10, load_end_at: '08:00', transit_hours: 2 },
    ],
  });
  const byOp = new Map(plan.unscheduled.map((x) => [x.operation, x.reason]));
  ok('من غير زمن طريق = UNKNOWN_ETA', byOp.get('NO-TRANSIT') === 'UNKNOWN_ETA', [...byOp]);
  ok('من غير مستقبل مسجّل = NO_RECEIVER', byOp.get('NO-RECEIVER') === 'NO_RECEIVER', [...byOp]);
  ok('كل سبب مكتوب عربي وإنجليزي', plan.unscheduled.every((x) => x.reason_ar && x.reason_en), plan.unscheduled);
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('UNLOAD-PLAN-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
