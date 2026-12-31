'use strict';
// test/ui-228-openitems-naming.test.js — UI-228
// العيب: الاختصار السريع اسمه «التنبيهات» وبيفتح #/openitems اللي اسمها في القايمة «المفتوح»،
// وفيه كمان جرس «الإشعارات» — ٣ كلمات لمفهومين. المطلوب: اسم واحد للمفهوم الواحد.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
ok(!/\['openitems', 'التنبيهات'\]/.test(SRC), 'الاختصار مابقاش اسمه «التنبيهات»');
ok(/\['openitems', 'المفتوح'\]/.test(SRC), 'الاختصار بقى بنفس اسم القايمة «المفتوح»');
ok(/NAV[\s\S]{0,4000}\['openitems', 'المفتوح'\]/.test(SRC) || /'openitems', 'المفتوح'/.test(SRC), 'نفس الاسم في القايمة والاختصار');
ok(/الإشعارات/.test(SRC), 'جرس «الإشعارات» لسه للمفهوم التاني (مش اتلغى)');
console.log('\nui-228: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
