'use strict';
// test/ui-141-place-delete-confirm.test.js — UI-141
// العيب: حذف مكان من شيت «أماكني» جوه فورم الطلب كان بضغطة واحدة من غير تأكيد،
// والزرار الصغير مالوش aria-label (title بس) — يعني قارئ الشاشة مش عارف هو إيه.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf("'portal/places/' + p.id + '/delete'");
const s = i > 0 ? SRC.lastIndexOf("class: 'pl-del'", i) : -1;
const block = i > 0 ? SRC.slice(s, SRC.indexOf("'أُزيل من أماكني'", i) + 20) : '';
ok(i > 0 && block.length > 60, 'زرار حذف المكان موجود');
ok(/aria-label/.test(block), 'الزرار له aria-label');
ok(/askConfirm\(/.test(block), 'الحذف بيسأل تأكيد');
const iC = block.indexOf('askConfirm'), iA = block.indexOf("'/delete'");
ok(iC > 0 && iA > iC, 'التأكيد قبل الحذف');
ok(/p\.name/.test(block), 'الرسالة بتسمّي المكان');
console.log('\nui-141: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
