'use strict';
// test/ui-240-quote-line-delete-confirm.test.js — UI-240
// العيب: «حذف الخط بالكامل» في شاشة أسعار الخطوط كان بيحذف الخط بكل أنواع العربيات وأسعارها
// بضغطة واحدة من غير تأكيد ولا تراجع.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf("title: 'حذف الخط بالكامل'");
const s = SRC.lastIndexOf("h('button'", i);
const e = SRC.indexOf("'×')", i);
const block = i > 0 ? SRC.slice(s, e + 4) : '';
ok(block.length > 60, 'زرار حذف الخط موجود');
ok(/askConfirm\(/.test(block), 'الحذف بيسأل تأكيد');
const iC = block.indexOf('askConfirm'), iD = block.indexOf('lines.splice');
ok(iC > 0 && iD > iC, 'التأكيد قبل الحذف');
ok(/أنواع العربيات|truck/.test(block), 'الرسالة بتقول إيه اللي هيتحذف مع الخط');
ok(/'aria-label'/.test(block), 'الزرار له aria-label');
console.log('\nui-240: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
