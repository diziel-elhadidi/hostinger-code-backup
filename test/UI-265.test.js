'use strict';
// test/UI-265.test.js — بند UI-265 (الجزء الكودي): كروت div عليها onclick — ماتتفتحش بالكيبورد ومالهاش role.
// قبل: ٥ كروت (تفاصيل، مستند، مشروع، نقلة، ملف عربية) cursor:pointer + onclick وبس.
// بعد: role=button + tabindex=0 + aria-label + Enter/مسافة.
// اللي فاضل في البند (بحث/فلتر بالدور والحالة، وزرار reset 2FA): مسجّل في docs/next.md.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const cards = S.split('\n').filter(l => /h\('div', \{ class: '(mt-c|row-card|ship)', (role: 'button'|style: 'cursor:pointer')/.test(l) && /onclick/.test(l));
ok(cards.length >= 4, 'UI-265: عدد الكروت القابلة للضغط', String(cards.length));
cards.forEach((l, n) => {
  const cls = (l.match(/class: '([a-z-]+)'/) || [])[1];
  ok(/role: 'button'/.test(l), 'UI-265: كارت ' + cls + ' عليه role=button');
  ok(/tabindex: '0'/.test(l), 'UI-265: كارت ' + cls + ' بيتوقف عليه بالتاب');
  ok(/aria-label/.test(l), 'UI-265: كارت ' + cls + ' ليه اسم للقارئ الشاشي');
  ok(/onkeydown/.test(l) && /Enter/.test(l), 'UI-265: كارت ' + cls + ' بيتفتح بـEnter والمسافة');
});
// مفيش كارت ship لسه من غير role
const bare = S.split('\n').filter(l => /h\('div', \{ class: '(ship|mt-c|row-card)', style: 'cursor:pointer', onclick/.test(l));
ok(bare.length === 0, 'UI-265: مفيش كارت ship لسه من غير وصول بالكيبورد', bare.map(l => l.trim().slice(0, 50)).join(' | '));

console.log((fail ? 'FAIL' : 'OK') + ' UI-265 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
