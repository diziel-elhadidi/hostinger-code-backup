'use strict';
// test/ui-259.test.js — بند UI-259: سقف ١٠٠ عربية / ٢٠٠ طلب ربط من غير «عرض المزيد».
//
// العيب القديم: تبويب العربيات كان بيقصّ على ١٠٠ كود، وطلبات الربط على ٢٠٠، والنص بيقول
// «ظاهر N» بس مفيش أي طريقة تشوف الباقي — الشاشة بتبان كأنها كل الأسطول.
// الإصلاح: السقف بقى قابل للزيادة من الشاشة نفسها («عرض المزيد») والعدد الفاضل ظاهر.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

ok(!/codes\.slice\(0, 100\)/.test(APP), 'UI-259: مفيش قصّ ثابت على ١٠٠ عربية');
ok(!/\.includes\(ui\.q\)\)\.slice\(0, 200\)/.test(APP), 'UI-259: مفيش قصّ ثابت على ٢٠٠ طلب ربط');
ok(/const _lim = ui\.lim \|\| 100;/.test(APP), 'UI-259: حد العربيات من ui.lim');
ok(/const _reqLim = ui\.rlim \|\| 200;/.test(APP), 'UI-259: حد طلبات الربط من ui.rlim');
const more = APP.match(/onclick: \(\) => \{ ui\.lim = _lim \+ 100; draw\(\); \}/g) || [];
const moreReq = APP.match(/onclick: \(\) => \{ ui\.rlim = _reqLim \+ 200; draw\(\); \}/g) || [];
ok(more.length === 1, 'UI-259: «عرض المزيد» للعربيات موجود وبيعيد الرسم', String(more.length));
ok(moreReq.length === 1, 'UI-259: «عرض المزيد» لطلبات الربط موجود', String(moreReq.length));
ok(/عرض المزيد \(' \+ \(codes\.length - cards\.length\) \+ ' فاضل\)/.test(APP), 'UI-259: بيقول كام عربية فاضلة');
ok(/عرض المزيد \(' \+ \(_reqAll\.length - _reqLim\) \+ ' فاضل\)/.test(APP), 'UI-259: بيقول كام طلب فاضل');
ok(/_reqAll\.slice\(0, _reqLim\)/.test(APP) && /codes\.slice\(0, _lim\)/.test(APP), 'UI-259: لسه بيعرض صفحة واحدة بس في المرة');

console.log((fail ? 'FAIL' : 'OK') + ' ui-259 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
