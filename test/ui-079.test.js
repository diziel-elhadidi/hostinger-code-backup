'use strict';
// test/ui-079.test.js — بند UI-079: رسايل رفع المرفقات باينة، مش سطر رمادي باهت.
//
// العيب القديم في attachBox (public/app.js): رسالة «اختر نوع المرفق الأول» و«اختر ملفاً أولاً»
// وخطأ الرفع من السيرفر كانوا بيتكتبوا في <small class="muted"> — رمادي باهت، فالمستخدم
// مش بياخد باله إن الرفع فشل ويفتكر إنه تم.
// الإصلاح: عنصر واحد att-msg بيتحول لحالة خطأ (class err) في الحالات اللي بتمنع الرفع أو تفشّله.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const start = APP.indexOf('function attachBox(entity, code, defKind) {');
ok(start > 0, 'UI-079: attachBox موجودة');
let body = '';
if (start > 0) {
  const open = APP.indexOf('{', start);
  let depth = 0, end = -1;
  for (let k = open; k < APP.length; k++) {
    const ch = APP[k];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (!depth) { end = k + 1; break; } }
  }
  body = APP.slice(start, end);
}
ok(body.length > 500, 'UI-079: جسم الدالة اتقرأ', body.length);

ok(/msg = h\('div', \{ class: 'att-msg'/.test(body), 'UI-079: رسالة الرفع عنصر att-msg مش small.muted');
ok(!/msg = h\('small'/.test(body), 'UI-079: مفيش رسالة رفع في <small> رمادي');
ok(/const say = \(text, isErr\)/.test(body), 'UI-079: في دالة say بتحوّل الرسالة لحالة خطأ');

// الرسايل اللي بتمنع الرفع لازم تكون خطأ واضح
ok(/say\(tr\('اختر نوع المرفق الأول'\), true\)/.test(body), 'UI-079: «اختر نوع المرفق الأول» = خطأ');
ok(/say\(tr\('اختر ملفاً أولاً'\), true\)/.test(body), 'UI-079: «اختر ملفاً أولاً» = خطأ');
// ٣١ ديسمبر ٢٠٢٦: الحد بقى من الإعدادات (upLimit) مش رقم مكتوب — الرسالة لسه خطأ واضح،
//   بس الفحص بقى يتطلب إن الحد ييجي من upLimit() بدل ما يتطلب رقم ٨.
ok(/say\(tr\('حجم الملف أكبر من ' \+ \(upLimit\(\)[^)]*\) \+ ' ميجا'\), true\)/.test(body), 'UI-079: «الملف أكبر من الحد» = خطأ (الحد من الإعدادات)');
// خطأ السيرفر = خطأ، والإلغاء = معلومة (مش خطأ)
ok(/say\(\(e && e\.name === 'AbortError'\) \? tr\('تم إلغاء الرفع'\) : tr\(e\.message\), !\(e && e\.name === 'AbortError'\)\)/.test(body), 'UI-079: فشل الرفع من السيرفر بيطلع كخطأ، والإلغاء معلومة');

console.log((fail ? 'FAIL' : 'OK') + ' ui-079 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
