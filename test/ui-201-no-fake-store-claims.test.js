'use strict';
// UI-201: مفيش ادعاء إن التطبيق منشور على جوجل بلاي، ومفيش تعليم يخوّف العميل بسماح تثبيت من المتصفح.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const sheet = app.slice(app.indexOf('function appsSheet()'), app.indexOf('function appsBtn('));
console.log('UI-201 — مفيش وعود نشر مش حقيقية');
t(!/جاية قريب/.test(sheet), 'مفيش «جاية قريب» في نافذة التطبيقات');
t(/مش منشورين على جوجل بلاي/.test(sheet), 'بتقول بصراحة إنهم مش منشورين على المتاجر');
t(/نسخة الويب/.test(sheet) && /من غير أي تثبيت/.test(sheet), 'بتدّي بديل واضح من غير تثبيت');
t(/تأكيد التثبيت من المتصفح/.test(sheet), 'شرح التثبيت بقى طبيعي مش مخيف');
t(!/اسمح بتثبيت التطبيقات/.test(sheet), 'مفيش لغة «اسمح بتثبيت التطبيقات» المخيفة');
t(/APK\[kind\]\[0\]/.test(sheet), 'زرار التحميل لسه موجود (مفيش ميزة اتشالت)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
