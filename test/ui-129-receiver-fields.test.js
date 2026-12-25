'use strict';
// test/ui-129-receiver-fields.test.js — UI-129
// العيب: فورم إنشاء الطلب مفيهوش اسم/موبايل المستلم ولا مرجع العميل، مع إن الكيان والسيرفر
// بيقبلوهم (meta.js:447) وشاشة التعديل بتعرضهم. المطلوب: خانات اختيارية في الإنشاء،
// القيمة تتبعت لو اتكتبت، ومن غير أي حارس إجباري جديد.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
for (const f of ['receiver_name', 'receiver_phone', 'receiver_note', 'client_ref']) ok(new RegExp("'" + f + "'").test(SRC), 'خانة ' + f + ' موجودة في الفورم');
ok(/بيانات المستلم ومرجع العميل \(اختياري\)/.test(SRC), 'القسم معنون «اختياري»');
ok(/if \(rcName\) b\.receiver_name/.test(SRC) && /if \(rcPhone\) b\.receiver_phone/.test(SRC), 'القيم بتتبعت للسيرفر لو اتكتبت');
ok(/if \(cref\) b\.client_ref/.test(SRC), 'مرجع العميل بيتبعت لو اتكتب');
ok(!/miss\.push\('اسم المستلم'\)/.test(SRC) && !/miss\.push\('تليفون المستلم'\)/.test(SRC), 'مفيش حارس إجباري جديد على المستلم');
ok(!/miss\.push\('مرجع العميل'\)/.test(SRC), 'مرجع العميل اختياري');
console.log('\nui-129: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
