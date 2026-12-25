'use strict';
// test/ui-303.test.js — بند UI-303: زرار إيموجي (💬) فيه title ومفيهوش aria-label.
// التيست بيثبت الجزء اللي اتعمل (aria-label). «المساحة الصغيرة» لسه مفتوح — محتاج معاينة بصرية.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
// ٢٥ ديسمبر ٢٠٢٦: الزرار بقى بيستخدم emoIcon('chat') (أيقونة موحّدة) بدل الإيموجي الحرفي 💬.
// الشرط اللي بيهم (aria-label موجود) ما اتغيّرش.
const btns = APP.match(/h\('button', \{[^}]*asst-hbtn[^}]*\}, (?:'💬'|emoIcon\('chat'\))\)/g) || [];
ok(btns.length >= 1, 'UI-303: زرار المساعد موجود', String(btns.length));
ok(btns.every((b) => /'aria-label': 'المساعد'/.test(b)), 'UI-303: كل نسخة من الزرار ليها aria-label', btns.filter((b) => !/aria-label/.test(b)).length + ' بدون');
console.log((fail ? 'FAIL' : 'OK') + ' ui-303 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
