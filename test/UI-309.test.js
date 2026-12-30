'use strict';
// test/UI-309.test.js — بند UI-309: نفس الشاشة بمصطلحين. الزرار «تسجيل عربية» والنص الفاضي بيقول
// «اضغط «تسجيل شاحنة»»، وعمود الجدول «اللوحة» مش واضح.
// بعد: النص الفاضي بيقول «تسجيل عربية» زي الزرار والنافذة، والعمود «رقم اللوحة»،
// والاتنين ليهم إنجليزي في القاموس المرجعي.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n', 'catalog.json'), 'utf8'));
const ars = new Set(Object.values(CAT.entries).map(v => v && v.ar));

ok(!/لم تسجّل شاحنة بعد/.test(S), 'UI-309: النص الفاضي مابقاش «تسجيل شاحنة»');
ok(/لم تسجّل عربية بعد\. اضغط «تسجيل عربية»/.test(S), 'UI-309: النص الفاضي بيقول «تسجيل عربية» زي الزرار');
ok(/\['الكود', 'رقم اللوحة', 'النوع', 'الحالة', 'الاعتماد'\]/.test(S), 'UI-309: عمود «رقم اللوحة»');
ok(ars.has('رقم اللوحة'), 'UI-309: «رقم اللوحة» في القاموس');
ok(ars.has('لم تسجّل عربية بعد. اضغط «تسجيل عربية» وسجّل عربيتك باسمك، وستنتظر اعتماد الإدارة كأي عربية على المنصة.'), 'UI-309: النص الفاضي الجديد في القاموس');
const EN = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8');
ok(/"رقم اللوحة":"Plate number"/.test(EN), 'UI-309: الإنجليزي متولّد في i18n-en.js');
ok(/You haven't registered a vehicle yet/.test(EN), 'UI-309: إنجليزي النص الفاضي متولّد');
// الزرار والنافذة زي ما هم
ok(/'تسجيل عربية'/.test(S), 'UI-309: الزرار «تسجيل عربية» زي ما هو');
ok(/تسجيل عربية باسمي/.test(S), 'UI-309: النافذة «تسجيل عربية باسمي» زي ما هي');

console.log((fail ? 'FAIL' : 'OK') + ' UI-309 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
