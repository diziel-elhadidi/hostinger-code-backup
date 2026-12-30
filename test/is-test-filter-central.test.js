'use strict';
// HARDCODED-IS-TEST-FILTER-IN-9-PLACES — فلتر صفوف التيست مكانه طبقة واحدة (db.js / marksfilter / D.noTest)،
// مش مكتوب بالإيد في كل استعلام. اللي كان مسجّل: datagaps.js:52 · licinput.js:117 · linking.js:488 · portal.js:2781 ·
// server.js:1416 · server.js:1457 · site.js:20 · site.js:27 · truckfile.js:49 — الشاشات كانت بتشوف ٦٢ عربية بدل ٦٩
// وعدّاد النقلات صفر، لأن كل موضع بيفلتر بطريقته.
// الوضع الحالي في release: ٨ من ٩ بقوا بيمرّوا على الطبقة المركزية (D.noTest)، والفاضل site.js:20 قرار مالك صريح
// (العدّاد يعدّ الحقيقي بس، والتعليق فوقه بيقول كده). التيست ده بوابه: أي فلتر إيد جديد = فشل.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const FILES = ['datagaps.js', 'licinput.js', 'linking.js', 'portal.js', 'server.js', 'site.js', 'truckfile.js'];
const RAW = /is_test\s*=\s*0|COALESCE\(\s*is_test\s*,\s*0\s*\)\s*=\s*0/;   // فلتر WHERE بس — مش كتابة قيمة ولا تعليق
const ALLOW = /TEST-FILTER|قرار المالك|قرار محمد/;   // سطر معلَّم ومبرَّر بجانبه

const bad = [];
for (const f of FILES) {
  const lines = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n');
  lines.forEach((ln, i) => {
    if (!RAW.test(ln)) return;
    if (/^\s*(\/\/|\*|\/\*)/.test(ln)) return;   // تعليق مش استعلام
    if (ALLOW.test(ln) || ALLOW.test(lines[i - 1] || '')) return;   // مبرَّر في نفس السطر أو السطر اللي فوقه
    bad.push(f + ':' + (i + 1) + ' :: ' + ln.trim().slice(0, 90));
  });
}
ok(bad.length === 0, 'HARDCODED-IS-TEST-FILTER-IN-9-PLACES: مفيش فلتر is_test مكتوب بالإيد من غير تبرير في الملفات التسعة', bad);

// الطبقة المركزية موجودة وبتستخدم في الأماكن دي (مش الفلتر اليدوي)
const D = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
ok(/function noTest/.test(D), 'HARDCODED-IS-TEST-FILTER-IN-9-PLACES: D.noTest هي الطبقة المركزية');
for (const f of ['portal.js', 'server.js']) {
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  ok(/noTest\(/.test(s), 'HARDCODED-IS-TEST-FILTER-IN-9-PLACES: ' + f + ' بيمرّ على D.noTest');
}

// site.js:20 — القرار المبرَّر لسه موجود ومعلَّم (مش اتشال بالغلط)
{
  const s = fs.readFileSync(path.join(ROOT, 'site.js'), 'utf8');
  ok(/قرار المالك/.test(s), 'HARDCODED-IS-TEST-FILTER-IN-9-PLACES: استثناء site.js مبرَّر ومعلَّم (قرار المالك)');
}

console.log('\nis-test-filter-central: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
