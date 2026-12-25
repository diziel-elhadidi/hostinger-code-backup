'use strict';
// test/ui-292.test.js — بند UI-292: خانة الدخول dir=auto بدون inputmode، وأرقام عربي (٠١٠…) مش بتتحول،
// والعنوان بيقول «ادخل برقم موبايلك» بس مع إن الخانة بتقبل اسم المستخدم كمان.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const uLine = /const u = h\('input', \{ autocomplete: 'username'[^}]*\}\)/.exec(APP);
ok(!!uLine, 'UI-292: خانة الدخول موجودة');
ok(!!uLine && /inputmode: 'text'/.test(uLine[0]), 'UI-292: inputmode محدد على خانة الدخول');
ok(!!uLine && /autocapitalize: 'off'/.test(uLine[0]), 'UI-292: autocapitalize مقفول');

const dz = /const dzDigits = \(x\) => ([^;]+);/.exec(APP);
ok(!!dz, 'UI-292: دالة تحويل الأرقام موجودة');
if (dz) {
  const fn = vm.runInNewContext('(x) => ' + dz[1]);
  ok(fn('٠١٠٠١٢٣٤٥٦٧') === '01001234567', 'UI-292: أرقام عربي شرقية بتتحول لاتيني', fn('٠١٠٠١٢٣٤٥٦٧'));
  ok(fn('۰۱۰۰') === '0100', 'UI-292: أرقام فارسية بتتحول لاتيني', fn('۰۱۰۰'));
  ok(fn('01001234567') === '01001234567', 'UI-292: اللاتيني ما بيتغيرش');
  ok(fn('melhadidi') === 'melhadidi', 'UI-292: اسم المستخدم ما بيتغيرش');
  ok(fn('') === '' && fn(null) === '', 'UI-292: الفاضي ما بيكسرش');
}
ok(/username: dzDigits\(u\.value\)\.trim\(\)/.test(APP), 'UI-292: الدخول بيبعت الرقم بعد التحويل');
ok(/ادخل برقم موبايلك أو اسم المستخدم/.test(APP), 'UI-292: العنوان بيقول إن الخانة بتقبل الاتنين');

console.log((fail ? 'FAIL' : 'OK') + ' ui-292 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
