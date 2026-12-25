'use strict';
// test/uj-hr-6-1.test.js — بند UJ-HR-6.1: رصيد كل موظف (إجازات/سلف).
// البند متصنّف «موجود في الكود — محتاج إثبات». التيست ده إثبات كود (مش تشغيل):
// مفيش داتابيز في البيئة، فبيتحقق من الحساب والحمايات في المصدر مش من نتيجة استعلام حقيقي.
// مفيش فشل-أول — التيست بيثبت الحماية الحالية.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const H = fs.readFileSync(path.join(__dirname, '..', 'hr.js'), 'utf8');

// 1) الحساب نفسه: total - used، والاستخدام بيتحسب بتقاطع الأيام مع السنة
const lb = H.match(/function leaveBalance\(emp, year\) \{[\s\S]*?\n\}/);
ok(!!lb, 'UJ-HR-6.1: دالة leaveBalance موجودة');
const body = lb ? lb[0] : '';
ok(/const total = pay\.leave_days == null \? leaveDefault\(\) : \+pay\.leave_days/.test(body), 'UJ-HR-6.1: الرصيد السنوي من ملف الموظف أو الافتراضي');
ok(/left: total - used/.test(body), 'UJ-HR-6.1: المتبقي = الكل − المستخدم');
ok(/kind='سنوية'/.test(body), 'UJ-HR-6.1: بيحسب الإجازات السنوية بس');
ok(/status=\?/.test(body) && /overlap\(/.test(body), 'UJ-HR-6.1: بيحسب المقبول بس وبتقاطع الأيام مع السنة');

// 2) الرصيد معروض لكل موظف (ملف الموظف + شاشة الموظف نفسه)
ok(/balance: leaveBalance\(e\.code, month\.slice\(0, 4\)\)/.test(H), 'UJ-HR-6.1: ملف الموظف بيرجّع رصيده');
ok(/balance: leaveBalance\(me, K\.todayISO\(\)\.slice\(0, 4\)\)/.test(H), 'UJ-HR-6.1: الموظف بيشوف رصيده');
ok(/leaves: db\.prepare\('SELECT \* FROM hr_leaves WHERE emp=\?/.test(H), 'UJ-HR-6.1: إجازات الموظف جنب الرصيد');

// 3) الرصيد محمي مرتين: عند الطلب وعند الاعتماد
ok(/if \(body\.kind === 'سنوية'\) \{ const b = leaveBalance\(target\.code, body\.from_date\.slice\(0, 4\)\); if \(days > b\.left\) throw bad\(/.test(H), 'UJ-HR-6.1: منع طلب إجازة أكبر من الرصيد');
ok(/p\[3\] === 'approve' && l\.kind === 'سنوية'\) \{ const b = leaveBalance\(l\.emp, l\.from_date\.slice\(0, 4\)\); if \(l\.days > b\.left\) throw bad\(/.test(H), 'UJ-HR-6.1: منع اعتماد إجازة أكبر من الرصيد');

// 4) السلف: نوع مؤثر في حساب الشهر
ok(/const ADJ = \['خصم', 'سلفة', 'مكافأة', 'عمولة'\]/.test(H), 'UJ-HR-6.1: السلفة نوع مؤثر في المرتب');
ok(/advances = sum\('سلفة'\)/.test(H), 'UJ-HR-6.1: السلف بتتجمّع في حساب الشهر');

console.log((fail ? 'FAIL' : 'OK') + ' uj-hr-6-1 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
