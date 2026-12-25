'use strict';
// test/UI-278.test.js — بند UI-278 (الجزء الكودي): تواريخ مش بصيغة dd/mm/yyyy الموحّدة.
// قرار محمد ٢٠ ديسمبر ٢٠٢٦: dd/mm/yyyy بأرقام لاتينية، وممنوع MM/DD/YYYY.
// قبل: control.js كان بيطبع d/m/yyyy من غير أصفار، وtwofa.js وdevplan-detail.js كانوا بيستخدموا
// التنسيق المحلي للمتصفح — على en-US بيطلع MM/DD/YYYY.
// بعد: التلاتة بيطبعوا dd/mm/yyyy بأصفار، وبنشغّل الدوال الحقيقية من الملفات.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const grab = (src, re) => { const m = src.match(re); return m ? m[0] : null; };
const build = (code, name) => { try { return new Function(code + '; return ' + name + ';')(); } catch (e) { return null; } };

const C = R('control.js'), T = R('twofa.js'), D = R('devplan-detail.js');

// control.js
const p2src = grab(C, /function p2\(n\) \{[^\n]*\n/);
const whenSrc = grab(C, /function when\(s\) \{[\s\S]*?\n  \}/);
ok(!!p2src && !!whenSrc, 'UI-278: when() في control.js موجودة');
const when = (p2src && whenSrc) ? build(p2src + whenSrc, 'when') : null;
ok(!!when, 'UI-278: when() بتتقري');
if (when) {
  ok(when(new Date(2026, 1, 5, 9, 7)) === '\u200e05/02/2026 · 09:07\u200e', 'UI-278: control.js dd/mm/yyyy باصفار', JSON.stringify(when(new Date(2026, 1, 5, 9, 7))));
  ok(when(new Date(2026, 11, 25)) === '\u200e25/12/2026 · 00:00\u200e', 'UI-278: control.js ٢٥ ديسمبر', JSON.stringify(when(new Date(2026, 11, 25))));
}

// twofa.js
const dmySrc = grab(T, /var dmy = function \(v\) \{[^\n]*\n/);
ok(!!dmySrc, 'UI-278: دالة dmy() في twofa.js موجودة');
const dmy = dmySrc ? build(dmySrc, 'dmy') : null;
if (dmy) {
  ok(dmy('2026-02-05T10:00:00Z') === '05/02/2026', 'UI-278: twofa.js dd/mm/yyyy', dmy('2026-02-05T10:00:00Z'));
  ok(dmy(new Date(2026, 0, 9)) === '09/01/2026', 'UI-278: twofa.js بيحط صفر', dmy(new Date(2026, 0, 9)));
}
ok(!/last_used_at \? new Date\(u\.last_used_at\)\.toLocaleDateString/.test(T), 'UI-278: twofa.js مابقاش يستخدم التنسيق المحلي للتاريخ');

// devplan-detail.js
const fdSrc = grab(D, /function fmtDate\(v\) \{[\s\S]*?\n  \}/);
ok(!!fdSrc, 'UI-278: fmtDate() في devplan-detail.js موجودة');
if (fdSrc) {
  ok(!/toLocaleDateString/.test(fdSrc), 'UI-278: devplan-detail.js مابقاش يستخدم التنسيق المحلي');
  ok(/p\(d\.getDate\(\)\) \+ '\/' \+ p\(d\.getMonth\(\) \+ 1\)/.test(fdSrc), 'UI-278: devplan-detail.js dd/mm/yyyy باصفار');
  const fmtDate = build(fdSrc, 'fmtDate');
  ok(!!fmtDate && fmtDate('2026-03-07') === '07/03/2026', 'UI-278: devplan-detail.js ناتج dd/mm/yyyy', fmtDate ? String(fmtDate('2026-03-07')) : 'n/a');
}

console.log((fail ? 'FAIL' : 'OK') + ' UI-278 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
