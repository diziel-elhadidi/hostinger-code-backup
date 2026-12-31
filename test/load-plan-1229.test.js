'use strict';
// test/load-plan-1229.test.js — LOAD-PLAN-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: تخطيط التحميل — كل نقلة تاخد ميعاد في بوابة بسعة معروفة، واللي مش لاقي مكان يتقال سببه.
const L = require('../loadplan');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

(function timeHelpers() {
  ok('٠٨:٣٠ = ٥١٠ دقيقة', L.minutesOf('08:30') === 510, L.minutesOf('08:30'));
  ok('الرجوع من الدقايق لصيغة الوقت', L.hhmm(510) === '08:30', L.hhmm(510));
  ok('وقت غلط بيرجع null (مش صفر)', L.minutesOf('25:00') === null && L.minutesOf('abc') === null, [L.minutesOf('25:00'), L.minutesOf('abc')]);
})();

(function capacity() {
  // بوابة واحدة ٠٨:٠٠–١٠:٠٠، موعد ساعة، ٣٠ طن في الموعد = سعة ٦٠ طن
  const plan = L.planLoads({
    date: '2026-12-29',
    docks: [{ code: 'D1', from: '08:00', to: '10:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }],
    trips: [
      { code: 'OP-1', tons: 20 },
      { code: 'OP-2', tons: 20 },
      { code: 'OP-3', tons: 30 },
    ],
  });
  ok('السعة ٦٠ طن والطلب ٧٠: اتنين اتخططول', plan.totals.planned === 2, plan.totals);
  ok('النقلة اللي مش لاقية مكان سببها مكتوب عربي/إنجليزي', plan.unscheduled.length === 1 && plan.unscheduled[0].reason === 'NO_CAPACITY' && !!plan.unscheduled[0].reason_ar && !!plan.unscheduled[0].reason_en, plan.unscheduled);
  ok('مفيش تجاوز لسعة الموعد (٢٠+٢٠ في موعدين)', plan.assignments.every((a) => a.tons <= 30), plan.assignments);
  ok('الاستخدام محسوب (٥٠ من ٦٠)', plan.totals.utilization === 0.83, plan.totals.utilization);
  ok('المواعيد بالترتيب الزمني', plan.assignments[0].slot_start <= plan.assignments[1].slot_start, plan.assignments);
})();

(function priorityAndReadiness() {
  const plan = L.planLoads({
    date: '2026-12-29',
    docks: [{ code: 'D1', from: '08:00', to: '12:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }],
    trips: [
      { code: 'LOW', tons: 5, priority: 0 },
      { code: 'URGENT', tons: 5, priority: 9 },
      { code: 'LATE-READY', tons: 5, ready_at: '09:30' },
    ],
  });
  ok('الأهم بياخد أول ميعاد', plan.assignments[0].operation === 'URGENT', plan.assignments.map((a) => [a.operation, a.slot_start]));
  ok('اللي جاهز ٠٩:٣٠ مش بياخد موعد ٠٨:٠٠', (plan.assignments.find((a) => a.operation === 'LATE-READY') || {}).slot_start === '10:00', plan.assignments);
})();

(function noDocks() {
  const plan = L.planLoads({ date: '2026-12-29', docks: [], trips: [{ code: 'OP-1', tons: 10 }] });
  ok('مفيش بوابة = كل النقلات مش متخططة', plan.assignments.length === 0 && plan.unscheduled.length === 1, plan);
  ok('السبب NO_DOCKS ومكتوب بلغتين', plan.unscheduled[0].reason === 'NO_DOCKS' && !!plan.unscheduled[0].reason_ar && !!plan.unscheduled[0].reason_en, plan.unscheduled[0]);
})();

(function badTrip() {
  const plan = L.planLoads({
    date: '2026-12-29',
    docks: [{ code: 'D1', from: '08:00', to: '09:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }],
    trips: [{ code: 'NO-TONS', tons: 0 }],
  });
  ok('نقلة من غير وزن = BAD_TRIP (مش بتتحسب صفر)', plan.unscheduled[0].reason === 'BAD_TRIP', plan.unscheduled);
})();

(function readyAfterWindow() {
  const plan = L.planLoads({
    date: '2026-12-29',
    docks: [{ code: 'D1', from: '08:00', to: '09:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }],
    trips: [{ code: 'OP-LATE', tons: 10, ready_at: '19:00' }],
  });
  ok('جاهزة بعد آخر ميعاد = AFTER_WINDOW', plan.unscheduled[0].reason === 'AFTER_WINDOW', plan.unscheduled);
})();

(function dockPinning() {
  const plan = L.planLoads({
    date: '2026-12-29',
    docks: [
      { code: 'D1', from: '08:00', to: '09:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 },
      { code: 'D2', from: '08:00', to: '09:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 },
    ],
    trips: [{ code: 'PINNED', tons: 10, dock: 'D2' }],
  });
  ok('النقلة المثبتة على بوابة تتحط فيها هي', plan.assignments[0].dock === 'D2', plan.assignments);
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('LOAD-PLAN-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
