'use strict';
// test/ui-004.test.js — UI-004
// العيب: اختيار «إسناد موظف أوبريشن» في #/dashboard كان بينادي POST taskplan/tasks
// والمسار مش موجود (taskplan.js فيها assign/proof بس) ⇒ 405 «للقراءة فقط» أو 403.
const fs = require('node:fs'), path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const TP = fs.readFileSync(path.join(__dirname, '..', 'taskplan.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

ok(!/api\('taskplan\/tasks'/.test(APP), 'الواجهة مبقتش بتنادي taskplan/tasks');
ok(!/mini-sel/.test(APP), 'اختيار الإسناد اتشال من كارت التنبيه');
// المسار فعلًا مش موجود على السيرفر — ده سبب العيب
ok(!/p\[1\] === 'tasks'/.test(TP), 'تأكيد: taskplan.js مافيهاش مسار tasks (assign/proof بس)');
ok(/p\[1\] === 'assign'/.test(TP), 'تأكيد: assign موجود — الإسناد الحقيقي محتاج كود مهمة');

console.log('\nui-004: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
