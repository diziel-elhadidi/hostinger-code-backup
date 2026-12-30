'use strict';
// test/uj-arch-01.test.js — بند UJ-ARCH-01: «أرشفة المحدد» والصفوف المؤرشفة بتفضل في القايمة.
// السبب: bulkRun كانت بتنتهي بـpickRows(); draw() — الرسم من نفس الكاش، فالصف المؤرشف يفضل ظاهر.
// الإصلاح: بعد أي عملية جماعية القايمة بتتعاد من السيرفر (reload)، والفشل لسه بيطلع توست + نافذة تفاصيل.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = APP.indexOf('const bulkRun = async (label, fn) =>');
ok(i > 0, 'UJ-ARCH-01: bulkRun موجودة');
const seg = APP.slice(i, i + 900);
const end = seg.indexOf('};');
const body = seg.slice(0, end + 2);
ok(/await reload\(\);/.test(body), 'UJ-ARCH-01: بعد العملية الجماعية بيعيد التحميل من السيرفر', body.slice(-80));
ok(!/pickRows\(\); draw\(\); \};$/.test(body), 'UJ-ARCH-01: مفيش رسم من الكاش القديم بعد العملية');
ok(/toast\(`\$\{label\}: \$\{ok\} تمت`/.test(body), 'UJ-ARCH-01: عدّاد النجاح/الفشل لسه بيظهر');
ok(/await askConfirm\('ما لم يُنفّذ:/.test(body), 'UJ-ARCH-01: تفاصيل اللي فشل لسه بتتعرض');
ok(/const reload = async \(\) => \{ await loadPage\(\); pickRows\(\); draw\(\); \};/.test(APP), 'UJ-ARCH-01: reload() بتعيد تحميل الصفحة فعلًا');
ok(/api\('archive', \{ method: 'POST', body: \{ e: key, code: c, on \} \}\)/.test(APP), 'UJ-ARCH-01: نداء الأرشفة زي ما هو (server.js:4051 بيقبل نفس الشكل)');
console.log((fail ? 'FAIL' : 'OK') + ' uj-arch-01 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
