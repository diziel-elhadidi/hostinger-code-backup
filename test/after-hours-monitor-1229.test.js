'use strict';
// test/after-hours-monitor-1229.test.js — AFTER-HOURS-MONITOR-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: أي حركة أو تغيير حالة بره أوقات التشغيل لازم تطلع تنبيه، والموافقة المكتوبة بتسكّت التنبيه.
const A = require('../afterhours');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

(function window() {
  const inside = A.inWindow('2026-12-29T10:00:00+02:00');   // الثلاثاء ١٠ الصبح
  ok('ثلاثاء ١٠ الصبح = جوه أوقات التشغيل', inside.inside === true, inside);
  const night = A.inWindow('2026-12-29T22:00:00+02:00');
  ok('ثلاثاء ١٠ بالليل = بره الوقت', night.inside === false && night.time_ok === false, night);
  const friday = A.inWindow('2026-12-25T10:00:00+02:00');   // الجمعة راحة
  ok('الجمعة ١٠ الصبح = بره (يوم راحة)', friday.inside === false && friday.day_ok === false, friday);
  const epoch = A.inWindow(Date.parse('2026-12-29T10:00:00+02:00'));
  ok('الطابع الزمني بالمللي ثانية بيتقرا زي ISO', epoch.inside === true, epoch);
  const overnight = A.inWindow('2026-12-29T23:30:00+02:00', { from: '22:00', to: '06:00', days: [2] });
  ok('نافذة بتعدّي نص الليل: ٢٣:٣٠ جوه', overnight.inside === true, overnight);
  const bad = A.inWindow('مش وقت');
  ok('وقت غلط = بره مع سبب (مش بيقع)', bad.inside === false && bad.reason === 'BAD_TS', bad);
})();

(function scanGrouping() {
  const res = A.scan({
    window: { from: '08:00', to: '20:00', days: [0, 1, 2, 3, 4, 6], tz_offset_minutes: 120 },
    events: [
      { operation: 'OP-1', at: '2026-12-29T23:00:00+02:00', kind: 'MOVE' },
      { operation: 'OP-1', at: '2026-12-29T23:40:00+02:00', kind: 'PING' },
      { operation: 'OP-1', at: '2026-12-29T10:00:00+02:00', kind: 'MOVE' },   // جوه الوقت — مش تنبيه
      { operation: 'OP-2', at: '2026-12-29T21:00:00+02:00', kind: 'STATUS' },
      { operation: 'OP-3', at: '2026-12-29T02:00:00+02:00', kind: 'PING' },
    ],
  });
  ok('التنبيهات متجمّعة على النقلة (٣ نقلات)', res.alerts.length === 3, res.alerts.map((a) => a.operation));
  const op1 = res.alerts.find((a) => a.operation === 'OP-1');
  ok('OP-1 فيه حدثين بره الوقت (اللي جوه اتساب)', op1.count === 2, op1);
  ok('OP-1 حركة عربية = خطر عالي', op1.severity === 'HIGH' && op1.kind === 'MOVE', op1);
  ok('OP-2 تغيير حالة = متوسط', res.alerts.find((a) => a.operation === 'OP-2').severity === 'MEDIUM', res.alerts);
  ok('OP-3 إشارة تتبع بس = منخفض', res.alerts.find((a) => a.operation === 'OP-3').severity === 'LOW', res.alerts);
  ok('الترتيب: العالي الأول', res.alerts[0].severity === 'HIGH', res.alerts.map((a) => a.severity));
  ok('الإجماليات متطابقة مع القايمة', res.totals.alerts === 3 && res.totals.high === 1 && res.totals.medium === 1 && res.totals.low === 1, res.totals);
  ok('كل تنبيه ليه نص عربي وإنجليزي', res.alerts.every((a) => a.detail_ar && a.detail_en && a.severity_ar && a.severity_en), res.alerts[0]);
  ok('أول وآخر وقت مسجّلين', op1.first_at < op1.last_at, { first: op1.first_at, last: op1.last_at });
})();

(function approved() {
  const res = A.scan({
    events: [{ operation: 'OP-4', at: '2026-12-29T23:00:00+02:00', kind: 'MOVE', approved_by: 'ops1' }],
  });
  ok('حركة بموافقة مكتوبة = مش تنبيه', res.alerts.length === 0, res.alerts);
})();

(function quiet() {
  const res = A.scan({ events: [{ operation: 'OP-5', at: '2026-12-29T12:00:00+02:00', kind: 'MOVE' }] });
  ok('حركة جوه الوقت = مفيش تنبيه', res.alerts.length === 0 && res.scanned === 1, res);
  const none = A.scan({});
  ok('مفيش أحداث = نتيجة فاضية مش خطأ', none.alerts.length === 0 && none.totals.alerts === 0, none.totals);
})();

if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('AFTER-HOURS-MONITOR-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
