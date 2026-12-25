'use strict';
// UI-211: اللصق في خانات كود التحقق مايبعتش تلقائي — نفس سلوك الكتابة (القرار مكتوب في التعليق).
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = app.indexOf('function otpCells(onFull)');
const fn = i >= 0 ? app.slice(i, app.indexOf('function otpSay', i)) : '';
console.log('UI-211 — مفيش إرسال تلقائي');
t(i >= 0, 'لقيت دالة خانات الكود');
t(!/if \(t\.length === 6 && onFull\) onFull\(val\(\)\)/.test(fn), 'اللصق مابقاش بيبعت تلقائي');
t(/onFull/.test(fn), 'الوسيط لسه موجود (لو حد احتاجه لاحقًا)');
t(/ممنوع الإرسال التلقائي/.test(app), 'القرار لسه مكتوب في التعليق زي ما هو');
t(/cells\[Math\.min\(t\.length, 5\)\]\.focus\(\)/.test(fn), 'بعد اللصق المؤشر بيروح لآخر خانة (السلوك لسه)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
