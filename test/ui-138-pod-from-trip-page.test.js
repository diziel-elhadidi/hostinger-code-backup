'use strict';
// UI-138: العميل يفتح إثبات التسليم (صورة/توقيع) من صفحة الرحلة، ومستندات «غرفتي» لها طريق.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = app.indexOf('function podBoxFor(code, hasPod)');
const box = i >= 0 ? app.slice(i, app.indexOf('\nfunction closeBox', i)) : '';

console.log('UI-138 — إثبات التسليم من صفحة الرحلة');
t(i >= 0, 'فيه صندوق إثبات التسليم في شاشة الرحلة');
t(/إثبات التسليم \(POD\)/.test(box), 'الصندوق مكتوب عليه إثبات التسليم (POD)');
t(/api\('portal\/client-room'\)/.test(box), 'بيجيب المستندات من نفس مصدر «غرفتي» (مفيش مصدر بيانات جديد)');
t(/filter\(\(x\) => String\(\(x && \(x\.op \|\| x\.code \|\| x\.ref\)\)/.test(box), 'بيعرض مستندات الرحلة دي بس');
t(/href: x\.url, target: '_blank'/.test(box), 'كل مستند لينك يتفتح (صورة أو PDF)');
t(/لسه مرفوعش/.test(box), 'لو الإثبات لسه مرفوعش بيقولها بوضوح بدل ما يسيب العميل يدوّر');
t(/href: '#\/room'/.test(box), 'فيه لينك مباشر لـ«غرفتي»');
t(/podBoxFor\(s\.code,/.test(app), 'الصندوق متحطوط في صفحة الرحلة نفسها');
t(/ناقص إثبات التسليم/.test(app), 'رسالة «ناقص إثبات التسليم» فضلت زي ما هي');
t(/#\/room/.test(app) && /items\.push\(\['room', 'غرفتي'/.test(app), '«غرفتي» موجودة في أقسام التطبيق (وبقت موصولة من تاب المزيد)');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
