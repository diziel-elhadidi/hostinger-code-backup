'use strict';
// test/ui-194-account-deletion-alias.test.js — UI-194
// العيب: روابط /en/account-deletion (وبنها /privacy/) بترجع 404 — السيرفر كان عنده
// /account-deletion و/account-deletion-en بس، والروابط دي مستخدمة في المتاجر والمراجع.
const fs = require('node:fs'), path = require('node:path');
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
ok(/cleanPth === '\/en\/account-deletion'/.test(SRV), 'راوت /en/account-deletion موجود كـalias');
ok(/cleanPth === '\/account-deletion-en'/.test(SRV), 'الراوت الأصلي /account-deletion-en لسه شغال');
ok(/'\/privacy\/'/.test(SRV), 'راوت /privacy/ (بشرطة) موجود');
console.log('\nui-194: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
