'use strict';
// test/ui-112-fuel-topup-decide-confirm.test.js — UI-112
// العيب: اعتماد ورفض شحن الوقود (شاشة محفظة الوقود) كانوا بضغطة واحدة من غير أي تأكيد،
// والرفض كان بيبعت سبب ثابت «مرفوض من الإدارة» من غير ما يسأل اللي بيرفض.
// المطلوب: تأكيد قبل الاعتماد (بالكود والمبلغ)، وسؤال عن السبب قبل الرفض، والسبب اللي يتكتب هو اللي يتبعت.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const a = SRC.indexOf('const topupRows = topups.map(');
const b = SRC.indexOf('const truckRows = trucks.map(', a);
const block = a > 0 && b > a ? SRC.slice(a, b) : '';
ok(block.length > 100, 'جدول شحن الوقود موجود', { a, b });
ok(/askConfirm\(/.test(block), 'الاعتماد بيسأل تأكيد قبل التنفيذ');
const iAsk = block.indexOf('askConfirm'), iApi = block.indexOf("/approve'");
ok(iAsk > 0 && iApi > iAsk, 'التأكيد قبل نداء السيرفر (مش بعده)');
ok(/اعتماد شحن/.test(block), 'رسالة التأكيد بتقول الشحن اللي هيتعتمد');
ok(/askText\(/.test(block), 'الرفض بيسأل عن سبب');
ok(/required: *true/.test(block), 'السبب إجباري');
ok(!/note: *'مرفوض من الإدارة'/.test(block), 'مفيش سبب ثابت «مرفوض من الإدارة» في زرار الرفض');
ok(/note: *(why|reason)/.test(block), 'السبب اللي اتكتب هو اللي بيتبعت للسيرفر');

console.log('\nui-112: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
