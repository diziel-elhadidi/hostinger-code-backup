'use strict';
// اختبار ثابت لعرض «بالموظف» في شاشة المهام (من غير سيرفر).
//   node test/tasks-emp.test.js
// بيتأكد من: الراوت وقراءته فقط · الصلاحية (المدير كل الموظفين وغيره نفسه بس) · التبويب التالت ·
// ملف الواجهة وتحميله · الترجمة · الألوان (كحلي/أبيض) · إن الكارت بيفلتر اللوحة.
const fs = require('node:fs'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const server = read('server.js');
const app = read('public/app.js');
const ui = read('public/tasks-emp.js');
const html = read('public/index.html');
const i18n = read('public/i18n-en.js');

ok(/p\[0\] === 'tasks' && p\[1\] === 'by-emp' && method === 'GET'/.test(server), 'السيرفر فيه GET /api/tasks/by-emp');
const route = server.slice(server.indexOf("p[1] === 'by-emp'"), server.indexOf("p[1] === 'no-login'"));
ok(/FROM tasks/.test(route), 'المصدر جدول tasks');
ok(!/\b(INSERT|UPDATE|DELETE|DROP|ALTER)\b/i.test(route), 'الراوت قراءة فقط (مفيش كتابة)');
ok(/assignee/.test(route) && /status/.test(route) && /proof_kind/.test(route) && /updated_at/.test(route), 'بيقرا assignee · status · proof_kind · updated_at');
ok(/no_proof/.test(route) && /direction/.test(route), 'بيرجّع بلا دليل واتجاه العمل');
ok(/isOwnerT \|\| \['admin', 'executive', 'ops_mgr'\]/.test(route), 'الصلاحية: المالك أو admin/executive/ops_mgr');
ok(/if \(!mgrT && key\.toLowerCase\(\) !== String\(u\.username \|\| ''\)\.toLowerCase\(\)\) continue;/.test(route), 'غير المدير بيشوف كارت نفسه بس');

ok(/function viewTabs\(ui, draw, reload, extra\)/.test(app), 'viewTabs بياخد تبويب إضافي');
ok(/key === 'tasks' \? \[\['byemp', 'بالموظف'\]\] : null/.test(app), 'التبويب التالت «بالموظف» للمهام بس');
ok(/key === 'tasks' && ui\.view === 'byemp'/.test(app) && /window\.tasksByEmpView/.test(app), 'الراوت بيرسم عرض الموظفين');
ok(/ui\.who = r\.name; ui\.view = 'board'/.test(ui), 'الدوس على الكارت يفلتر اللوحة على بنوده');
ok(/#1B2A31/.test(ui) && /#fff/.test(ui), 'ألوان الهوية: كحلي #1B2A31 وأبيض');
ok(/var\(--ink\)|var\(--card\)/.test(ui), 'بيستخدم متغيرات الثيم (فاتح/غامق)');
ok(!/display:\s*none/.test(ui), 'مفيش عنصر مخفي');
ok(/role: 'button'/.test(ui) && /onkeydown/.test(ui), 'الكارت قابل للدوس ومن الكيبورد');
ok(/<script src="\/tasks-emp\.js\?v=/.test(html), 'ملف الواجهة متحمّل في index.html');
for (const k of ['"بالموظف"', '"المهام — بالموظف"', '"بلا دليل: "', '"آخر حركة: "', '"محتاج إثبات"', '"مستني اعتماد"']) ok(i18n.includes(k + ':'), 'ترجمة إنجليزي: ' + k);

console.log(fails ? '\nFAILED: ' + fails : '\nتمام: 0 فشل');
process.exit(fails ? 1 : 0);
