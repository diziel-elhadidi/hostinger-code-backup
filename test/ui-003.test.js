'use strict';
// test/ui-003.test.js — UI-003
// العيب: الجداول العريضة بتطلب ٥٠ صف من السيرفر، وعدد الصفحات بيتحسب على ١٠٠،
// فالصفوف ٥١-١٠٠ مش بتظهر أبدًا في أي صفحة.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

ok(/const per0 = .{0,140}\? 50 : 100;/.test(SRC), 'فيه رقمين للصفحة: ٥٠ للجداول العريضة و١٠٠ لغيره');
ok(/ui\.per = per0;/.test(SRC), 'الرقم اللي طلبناه بيتحفظ في ui.per');
ok(/const per = ui\.per \|\| 100;/.test(SRC), 'حساب الصفحات بيستخدم نفس الرقم');
ok(!/const per = 100;/.test(SRC), 'مفيش ١٠٠ ثابتة في حساب الصفحات');
ok(/Math\.ceil\(totalN \/ per\)/.test(SRC), 'عدد الصفحات = الإجمالي ÷ نفس الرقم');

console.log('\nui-003: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
