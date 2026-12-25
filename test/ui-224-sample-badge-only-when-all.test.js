'use strict';
// test/ui-224-sample-badge-only-when-all.test.js — UI-224
// العيب: شارة «بيانات مقترحة — غير حقيقية» كانت بتظهر لو أي صف في الشاشة sample،
// حتى لو الشاشة كلها بيانات حقيقية وعليها صف تجريبي واحد.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
ok(!/all\.some\(r => r\.sample\) \? dzSampleBadge\(\)/.test(SRC), 'الشارة مابقتش بتطلع بـ«أي صف»');
ok(/all\.length && all\.every\(r => r\.sample\)/.test(SRC), 'الشارة بتطلع بس لما كل الصفوف تجريبية');
ok(/dzSampleBadge/.test(SRC), 'الشارة نفسها لسه موجودة');
console.log('\nui-224: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
