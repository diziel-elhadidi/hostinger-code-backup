'use strict';
// test/ui-252.test.js — بند UI-252: صفحة اسمها ومكانها بيوحوا «خريطة أسطول» وهي خطة مشروع.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(!/خطة الخريطة/.test(APP), 'UI-252: اسم «خطة الخريطة» اتشال من الواجهة');
ok(/\['mapplan', 'خطة المشروع'\]/.test(APP), 'UI-252: البند بقى «خطة المشروع»');
const fleetGroup = /\['الملاك والأسطول', \[([^\]]*)\]\]/.exec(APP);
ok(!!fleetGroup && !/mapplan/.test(fleetGroup[1]), 'UI-252: الصفحة خرجت من قسم الملاك والأسطول', fleetGroup ? fleetGroup[1].slice(0, 60) : 'no group');
const opsGroup = /\['التشغيل', \[([^\]]*)\]\]/.exec(APP);
ok(!!opsGroup && /mapplan/.test(opsGroup[1]), 'UI-252: الصفحة دخلت قسم التشغيل جنب المشاريع');
ok(/title = P\.title \|\| 'خطة المشروع'/.test(APP), 'UI-252: العنوان الافتراضي للصفحة بقى خطة المشروع');
ok(/جاري تحميل خطة المشروع/.test(APP), 'UI-252: نص التحميل بقى باسمها الصح');
ok(/k === 'mapplan' \? \['admin', 'executive'\]\.includes\(m\.user\.role\)/.test(APP), 'UI-252: صلاحية الصفحة ما اتغيرتش');
console.log((fail ? 'FAIL' : 'OK') + ' ui-252 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
