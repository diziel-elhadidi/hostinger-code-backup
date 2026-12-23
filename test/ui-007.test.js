'use strict';
// test/ui-007.test.js — UI-007
// العيب: القيد الجديد في #/journal/new كان بيبدأ is_test=1 والخانة متعلّمة افتراضيًا.
const fs = require('node:fs'), path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

ok(/const st = \{ entry_date: todayISO\(\), memo: '', ref: '', currency: 'EGP', is_test: 0,/.test(APP), 'القيد الجديد بيبدأ is_test = 0');
ok(!/currency: 'EGP', is_test: 1,/.test(APP), 'مفيش بداية is_test = 1 في أي شاشة قيود');
ok(/\(me\.role === 'admin' \|\| me\.is_owner\) \? h\('label'[\s\S]{0,200}قيد تجريبي/.test(APP), 'خانة «قيد تجريبي» ظاهرة للأدمن بس');
ok(/testIn\.checked \? 1 : 0/.test(APP), 'القيمة المبعوتة من الخانة نفسها');
ok(/is_test: e\.is_test \? 1 : 0/.test(APP), 'التعديل بيقرا الحالة الحقيقية للقيد');

console.log('\nui-007: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
