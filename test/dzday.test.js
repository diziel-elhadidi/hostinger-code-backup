'use strict';
// اختبار dzday — يوم التشغيل بتوقيت القاهرة (من غير قاعدة بيانات، بيشتغل في أي مكان)
//   node test/dzday.test.js
const day = require('../dzday');
let ok = 0, bad = 0;
function eq(name, got, want) {
  if (got === want) { ok++; console.log('✓ ' + name); }
  else { bad++; console.log('✗ ' + name + ' — طلع ' + JSON.stringify(got) + ' والمفروض ' + JSON.stringify(want)); }
}
// مصر: +٢ شتا و+٣ صيف (التوقيت الصيفي رجع ٢٠٢٣)
eq('صيف: ٢٢:٣٠ UTC = ١:٣٠ فجر القاهرة → بكرة', day.today('2026-07-01T22:30:00Z'), '2026-07-02');
eq('شتا: ٢٢:٣٠ UTC = ١٢:٣٠ فجر القاهرة → بكرة', day.today('2026-01-01T22:30:00Z'), '2026-01-02');
eq('شتا: ٢١:٣٠ UTC = ١١:٣٠ ليل القاهرة → نفس اليوم', day.today('2026-01-01T21:30:00Z'), '2026-01-01');
eq('صيف: ٢٠:٥٩ UTC = ١١:٥٩ ليل القاهرة → نفس اليوم', day.today('2026-07-01T20:59:00Z'), '2026-07-01');
eq('حدود التوقيت الصيفي (آخر جمعة أبريل): ٢١:٣٠ UTC', day.today('2026-04-24T21:30:00Z'), '2026-04-25');
eq('addDays يعبر الشهر', day.addDays('2026-01-31', 1), '2026-02-01');
eq('addDays سالب يعبر الشهر', day.addDays('2026-03-01', -1), '2026-02-28');
eq('addDays صفر', day.addDays('2026-12-17', 0), '2026-12-17');
eq('dayOf يقص أي طابع زمني', day.dayOf('2026-12-17T23:00:00Z'), '2026-12-17');
eq('تاريخ غلط يرجع null', day.today('مش تاريخ'), null);
console.log('\n' + (bad ? 'فشل: ' + bad + ' · نجح: ' + ok : 'تمام: ' + ok + ' اختبار'));
process.exit(bad ? 1 : 0);
