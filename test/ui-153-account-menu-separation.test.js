'use strict';
// test/ui-153-account-menu-separation.test.js — UI-153
// العيب: «حذف حسابي» كان جنب «خروج» على طول في نفس القايمة، فممكن يتداس بالغلط
// (حذف حساب نهائي مش زي خروج). المطلوب: فاصل واضح بينهم.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf("deleteMyAccount(); } }, 'حذف حسابي')");
const j = SRC.indexOf("'خروج')", i);
const seg = i > 0 && j > i ? SRC.slice(SRC.lastIndexOf('h(', i - 400), j + 10) : '';
ok(i > 0 && j > i, 'زرار «حذف حسابي» و«خروج» موجودين');
ok(/umenu-sep|border-top|hr\(/.test(seg), 'فيه فاصل بين «حذف حسابي» و«خروج»');
ok(/umenu-del/.test(seg) || /class: 'danger/.test(seg), 'زرار الحذف متمايز بصرياً');
console.log('\nui-153: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
