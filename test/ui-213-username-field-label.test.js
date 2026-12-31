'use strict';
// test/ui-213-username-field-label.test.js — UI-213
// العيب: خانة اسم المستخدم في «تغيير اسم المستخدم» من غير ليبل (value بس)، والأخطاء بتطلع toast
// بعيد عن الخانة، وخطأ «تعديل اسمي» بيطلع toast عادي مش أحمر.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf('function unameModal() {');
const j = SRC.indexOf('function nameModal()', i);
const fn = i > 0 && j > i ? SRC.slice(i, j) : '';
ok(fn.length > 100, 'مودال تغيير اسم المستخدم موجود');
ok(/'aria-label': 'اسم المستخدم'/.test(fn), 'الخانة لها aria-label');
ok(/h\('label', \{\}, 'اسم المستخدم/.test(fn), 'فيه ليبل ظاهر للخانة');
ok(/class: 'err'/.test(fn), 'فيه مكان خطأ جوه المودال');
ok(!/catch \(e\) \{ toast\(e\.message \|\| 'تعذر التغيير', true\); \}/.test(fn), 'الخطأ مابقاش toast بعيد عن الخانة');
const k = SRC.indexOf('function nameModal() {');
const k2 = SRC.indexOf('async function notifPrefsModal', k);
const nm = k > 0 ? SRC.slice(k, k2 + 2) : '';
ok(/toast\([\s\S]*?, true\)/.test(nm), 'خطأ «تعديل اسمي» بقى toast أحمر');
console.log('\nui-213: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
