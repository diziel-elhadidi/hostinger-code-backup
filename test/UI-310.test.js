'use strict';
// test/UI-310.test.js — بند UI-310: مستند «شهادة ميلاد» على عربية مش مفهوم للمالك.
// بعد: اللي بيتخزّن زي ما هو («شهادة ميلاد») عشان المستندات المرفوعة ماتتكسرش،
// واللي بيتعرض «شهادة ميلاد العربية (مستند الملكية)» + سطر شرح، في صف التسجيل وفي اختيار نوع المستند.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

ok(/const TRUCK_DOC_LABEL = \{ 'شهادة ميلاد': 'شهادة ميلاد العربية \(مستند الملكية\)' \}/.test(S), 'UI-310: خريطة الليبل موجودة');
ok(/const truckDocLabel = \(k\) => TRUCK_DOC_LABEL\[k\] \|\| k/.test(S), 'UI-310: دالة الليبل بترجع الأصل لو مش في الخريطة');
ok(/const TRUCK_DOC_KINDS = \['رخصة العربية', 'رخصة المقطورة', 'التوكيل', 'شهادة ميلاد'/.test(S), 'UI-310: القيمة المخزّنة «شهادة ميلاد» زي ما هي');
ok(/\['شهادة ميلاد', false\]/.test(S), 'UI-310: DOC_DEFS لسه بتستخدم القيمة الأصلية');
ok(/h\('b', \{\}, truckDocLabel\(kind\)\)/.test(S), 'UI-310: صف التسجيل بيعرض الليبل الواضح');
ok(/TRUCK_DOC_HINT\[kind\] \? h\('div'/.test(S), 'UI-310: سطر الشرح تحت المستند');
ok(/TRUCK_DOC_KINDS\.map\(k => h\('option', \{ value: k \}, truckDocLabel\(k\)\)\)/.test(S), 'UI-310: اختيار نوع المستند بيعرض الليبل والقيمة الأصلية');
ok(!/TRUCK_DOC_KINDS\.map\(k => h\('option', \{ value: k \}, k\)\)/.test(S), 'UI-310: مفيش اختيار لسه بيعرض الاسم القديم');
const EN = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8');
ok(/"شهادة ميلاد العربية \(مستند الملكية\)":"Vehicle registration \(proof of ownership\)"/.test(EN), 'UI-310: الليبل ليه إنجليزي');
ok(/The document proving the vehicle is yours/.test(EN), 'UI-310: الشرح ليه إنجليزي');

console.log((fail ? 'FAIL' : 'OK') + ' UI-310 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
