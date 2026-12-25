'use strict';
// UI-156: البحثين في نفس الشاشة بقى واضح الفرق بينهم — بحث سيرفر وبحث صفوف معروضة.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
console.log('UI-156 — بحثين واضحين');
t(!/placeholder: isNum\(f\.t\) \? '>100 أو 10-50' : 'بحث'/.test(app), 'خانة العمود مابقاش مكتوب عليها «بحث» زي البحث العام');
t(/placeholder: isNum\(f\.t\) \? '>100 أو 10-50' : 'تصفية العمود ده'/.test(app), 'خانة العمود بقت «تصفية العمود ده»');
t(/تصفية الصفوف المعروضة في الجدول \(مش بحث على السيرفر\)/.test(app), 'توضيح إنها بتفلتر المعروض بس');
t(/بحث في كل البيانات \(السيرفر\)/.test(app), 'البحث العام بيقول إنه على السيرفر');
t(/بيدوّر في كل البيانات مش في الصفوف المعروضة بس/.test(app), 'توضيح الفرق في tooltip البحث العام');
t(/'aria-label': 'بحث في كل البيانات'/.test(app), 'البحث العام متاح لقارئ الشاشة باسمه');
t(/ui\.filters\[f\.k\] = e\.target\.value; apply\(\)/.test(app), 'تصفية العمود لسه بتعمل فلتر محلي (زي ما هي)');
t(/ui\.search = e\.target\.value;/.test(app), 'البحث العام لسه بيروح للسيرفر (زي ما هو)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
