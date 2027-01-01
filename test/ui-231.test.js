'use strict';
// test/ui-231.test.js — بند UI-231: خطأ تحميل الشاشة بيطلع بزرار «حاول تاني»، والصفحة المفقودة ليها مخرج.
//
// العيب القديم (public/app.js):
//   ١) كذا شاشة كانت بتكتب سطر أحمر في main وخلاص — من غير «حاول تاني» رغم إن pageErr موجودة
//      (axle-configs · bol gate · docs · features).
//   ٢) «الصفحة غير موجودة» كانت <p> لوحده من غير أي رابط رجوع.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) صفحة مش موجودة: رابط رجوع + محاولة
const i404 = APP.indexOf("tr('الصفحة غير موجودة')");
ok(i404 > 0, 'UI-231: «الصفحة غير موجودة» موجودة');
const line404 = i404 > 0 ? APP.slice(APP.lastIndexOf('\n', i404), APP.indexOf('\n', i404)) : '';
ok(/#\/dashboard/.test(line404), 'UI-231: الصفحة المفقودة فيها رابط رجوع للوحة التحكم');
// ١ يناير ٢٠٢٧ (تحويل الواجهة للفصحى — فرع instinct/msa-0101): زرار المحاولة اتغيّر من «حاول تاني» لـ«حاول مرة أخرى» مع التحويل. التيست بيدوّر على نص الزرار، فاتحدّث المطلوب للنص الجديد. مفيش منطق اتغيّر.
ok(/حاول مرة أخرى/.test(line404), 'UI-231: الصفحة المفقودة فيها «حاول تاني»');

// ٢) شاشات التحميل بقت بتستخدم pageErr (رسالة + محاولة)
ok(/catch \(e\) \{ pageErr\(main, e, \(\) => route\(\)\); return; \}/.test(APP), 'UI-231: axle-configs بقت pageErr');
ok(/catch \(e\) \{ pageErr\(root, e, \(\) => route\(\)\); return; \}/.test(APP), 'UI-231: التوثيق بقت pageErr');
const pageErrCalls = (APP.match(/pageErr\(/g) || []).length;
ok(pageErrCalls >= 13, 'UI-231: عدد الشاشات اللي بتستخدم pageErr زاد', 'عدد: ' + pageErrCalls);

// ٣) مفيش سطر أحمر سايب من غير مخرج في مسارات التحميل
const bare = (APP.match(/main\.append\(h\('div', \{ class: 'err' \}, tr\(e\.message\)\)\)/g) || []).length;
ok(bare === 0, 'UI-231: مفيش main.append لسطر خطأ لوحده', 'باقي: ' + bare);
ok(/هذه الشاشة تحتاج منحة «فحص الصحة» من المالك'\), h\('div', \{ style: 'margin-top:8px' \}/.test(APP), 'UI-231: بطاقة الأمان فيها زرار محاولة مع الرسالة');

console.log((fail ? 'FAIL' : 'OK') + ' ui-231 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
