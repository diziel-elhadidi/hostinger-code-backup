'use strict';
// test/ui-127-ops-fields-collapsed.test.js — UI-127
// العيب: فورم طلب العميل فيه حقول تشغيل/حسابات (مصروفات بمبالغ · تأمين · عهدة · تصاريح · عطلة)
// وسط حقول الحجز، فالعميل بيتلخبط. المطلوب (قرار main): تجميعها في قسم مقفول «تشغيل/حسابات (اختياري)»
// **من غير ما تتشال ولا تتغير طريقة حسابها** — القيمة لازم تفضل بتوصل للسيرفر.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf('const secMoney = h(');
const j = SRC.indexOf('insWrap);', i);
const block = i > 0 && j > i ? SRC.slice(i, j + 20) : '';
ok(block.length > 100, 'بلوك المصروف/التأمين موجود');
ok(/h\('details'/.test(block), 'الحقول بقت جوه details (قسم يتقفل)');
ok(/تشغيل\/حسابات \(اختياري\)/.test(block), 'القسم اسمه «تشغيل/حسابات (اختياري)»');
ok(!/open: true|open: 'true'/.test(block), 'القسم مقفول افتراضياً');
ok(/expList/.test(block) && /insWrap/.test(block), 'الحقول نفسها لسه متولّدة في نفس المكان (مفيش حقل اتشال)');
ok(!/disabled: true/.test(block), 'الحقول مش متعطّلة — القيمة لسه بتتقرأ');
// القيمة بتوصل: أسماء الحقول لسه في بناء الـbody
ok(/expenses/.test(SRC) && /insurance/.test(SRC), 'منطق الحساب (مصروفات/تأمين) زي ما هو');
console.log('\nui-127: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
