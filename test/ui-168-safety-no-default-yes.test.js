'use strict';
// UI-168: مهمات الأمان مابقتش متعلّمة «نعم» من الأول — المالك لازم يجاوب على كل بند بنفسه.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = app.indexOf('const safeRows = TRUCK_SAFETY.map');
const block = i >= 0 ? app.slice(i, i + 900) : '';
console.log('UI-168 — مهمات الأمان بدون افتراضي «نعم»');
t(i >= 0, 'لقيت بلوك مهمات الأمان في تسجيل العربية');
t(/h\('option', \{ value: '' \}, '— اختر —'\)/.test(block), 'الاختيار بيبدأ فاضي («— اختر —»)');
t(!/safety\[k\] = 'نعم';/.test(block), 'مفيش تعليم «نعم» تلقائي');
t(/if \(s2\.value\) safety\[k\] = s2\.value; else delete safety\[k\]/.test(block), 'الإجابة بتتسجل بس لما المالك يختار');
t(/لسه مااخترتش: /.test(app), 'التسجيل بيقف ويقول البنود اللي مااتجاوبتش');
t(/missSafe\.length/.test(app), 'التحقق بيشمل كل بنود الأمان');
t(/TRUCK_SAFETY\.map\(\(\[k, l\]\)/.test(app), 'قائمة البنود نفسها من نفس المصدر (مفيش تكرار)');
t(/'نعم' \}, 'نعم'\)/.test(block) && /'لا' \}, 'لا'\)/.test(block), 'الاختيارين لسه موجودين (مفيش ميزة اتشالت)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
