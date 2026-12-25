'use strict';
// test/ui-116-deletion-runjob-confirm.test.js — UI-116
// العيب: زرار «تشغيل الجوب الآن» في شاشة طلبات حذف الحساب كان بينفّذ كل الطلبات المستحقة
// (تعمية نهائية مالهاش رجوع) من غير أي تأكيد ولا بيقول كام طلب هيتنفذ.
// المطلوب: تأكيد بيقول عدد الطلبات المفحوصة وكام واحد جاهز للتنفيذ، وبيرجّع من غير تنفيذ لو اترفض.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf("act('account-deletion/run-job'");
const s = i > 0 ? SRC.lastIndexOf("h('button'", i) : -1;
const block = i > 0 ? SRC.slice(s, SRC.indexOf('تشغيل الجوب الآن', i) + 30) : '';
ok(i > 0 && block.length > 80, 'زرار تشغيل الجوب موجود', { i });
ok(/askConfirm\(/.test(block), 'تشغيل الجوب بيسأل تأكيد');
const iC = block.indexOf('askConfirm'), iA = block.indexOf("act('account-deletion/run-job'");
ok(iC > 0 && iA > iC, 'التأكيد قبل التنفيذ');
ok(/جاهز/.test(block) && /تعمية/.test(block), 'الرسالة بتقول كام جاهز وإنها تعمية نهائية');
ok(/return;/.test(block), 'إلغاء التأكيد بيخرج من غير تنفيذ');

console.log('\nui-116: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
