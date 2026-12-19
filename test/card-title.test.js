'use strict';
// 2026-12-19 (عطل رندر): عنوان الكارت وخلية الجدول والتصدير لازم نص — مفيش [object Object].
const fs = require('node:fs'); const path = require('node:path');
let fails = 0; const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const line = src.split('\n').find((l) => l.startsWith('const txt = ') || l.startsWith('function txt('));   // 2026-12-19: الدالة معرّفة كـfunction txt في public/app.js
ok(!!line, 'دالة txt موجودة في app.js');
const txt = line.startsWith('function txt(') ? eval('(' + line.replace(/^function txt\(/, 'function (').replace(/;\s*$/, '') + ')') : eval(line.replace(/^const txt = /, '').replace(/;\s*$/, ''));
ok(txt('عنوان') === 'عنوان', 'نص → زي ما هو');
ok(txt({ title: 'مهمة ١' }) === 'مهمة ١', 'كائن → عنوانه');
ok(txt({ name: 'اسم' }) === 'اسم', 'كائن → اسمه');
ok(txt([{ title: 'أ' }, 'ب']) === 'أ • ب', 'مصفوفة → عناصرها');
ok(txt(null) === '' && txt(undefined) === '', 'فاضي → فاضي');
ok(txt(0) === '0', 'صفر → نص');
ok(!/\[object/.test(txt({ title: { name: 'x' } })), 'مفيش [object في أي حالة');
ok(/h\('b', \{\}, txt\(c\.title\)\)/.test(src), 'عنوان الكارت بيمر على txt');
ok(/title: txt\(r\.title\)/.test(src), 'كارت المهمة بيمر على txt');
ok(/v = txt\(v\);/.test(src), 'خلية الجدول بتممر على txt');
ok(/txt\(r\[f\.k\]\)/.test(src), 'تصدير CSV بيمر على txt');
ok(/if \(typeof out !== 'string'\)/.test(src), 'tr() ما ترجّعش كائن');
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
