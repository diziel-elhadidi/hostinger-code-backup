'use strict';
// test/UI-275.test.js — بند UI-275: بطاقات هَب الإدارة <a class=card> فيها إيموجي من غير أي ليبل للقارئ الشاشي.
// قبل: الإيموجي (📋 🗂️ ⚙️ 🛡️ 📱 🤝 🗑️) كان بيتقرا كنص، واللينك ملوش اسم مفهوم.
// بعد: الإيموجي aria-hidden، واللينك ليه aria-label فيه العنوان والوصف.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const i = S.indexOf("const card = ([href, title, desc, ic]) => h('a', { class: 'card'");
ok(i > 0, 'UI-275: بطاقة هَب الإدارة موجودة');
const seg = S.slice(i, S.indexOf('\n  main.replaceChildren(', i));
ok(/aria-label': title \+ ' — ' \+ desc/.test(seg), 'UI-275: اللينك ليه aria-label فيه العنوان والوصف');
ok(/'aria-hidden': 'true'/.test(seg), 'UI-275: الإيموجي مخفي عن القارئ الشاشي');
ok(/font-size:22px;line-height:1/.test(seg), 'UI-275: شكل الأيقونة ماتغيّرش');

console.log((fail ? 'FAIL' : 'OK') + ' UI-275 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
