'use strict';
// test/ui-006.test.js — UI-006
// العيب: شاشة المطابقة البنكية كانت بتبعت is_test:1 ثابت مع كل كشف حقيقي.
const fs = require('node:fs'), path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

const m = APP.match(/api\('bank\/statements', \{ method: 'POST', body: \{([^}]*)\}/);
ok(!!m, 'لقينا نداء استيراد الكشف');
const body = m ? m[1] : '';
ok(!/is_test: 1\b/.test(body), 'مفيش is_test:1 ثابت في الطلب');
ok(/is_test: testChk\.checked \? 1 : 0/.test(body), 'is_test جاي من خانة');
ok(/const testChk = h\('input', \{ type: 'checkbox', checked: false \}\)/.test(APP), 'الخانة مقفولة افتراضيًا');
ok(/isAdm \? h\('label'[\s\S]{0,160}كشف تجريبي/.test(APP), 'الخانة ظاهرة للأدمن بس وبعنوان واضح');
ok(/const isAdm = me\.role === 'admin' \|\| me\.is_owner/.test(APP), 'تعريف الأدمن من دور المستخدم');

console.log('\nui-006: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
