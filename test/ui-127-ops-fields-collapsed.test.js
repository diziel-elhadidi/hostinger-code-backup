'use strict';
// test/ui-127-ops-fields-collapsed.test.js — UI-127
// العيب: فورم طلب العميل فيه حقول تشغيل/حسابات (مصروفات بمبالغ · تأمين · عهدة · تصاريح · عطلة)
// وسط حقول الحجز، فالعميل بيتلخبط.
//
// ⚠ تحديث ٢٨ ديسمبر ٢٠٢٦ — مصدر القرار: قرار محمد 282219607 («الطلب ٦ خطوات»)، والمكتوب في الكود
//   عند `public/app.js` سطر تعليق UI-127-STEPS: «مفيش حقل جديد ومفيش حقل ضايع: نفس العناصر بتتنقل
//   بين حاويات الخطوات». القاعدة الحالية = **التلم في قسم/خطوات، مش الحذف**.
//   اللي اتغيّر في الفحص: كان بيطلب إن `expList` و`insWrap` يتولّدوا في نفس البلوك القديم؛
//   بعد الخطوات `expList` مش موجود خالص (اتلمّ/اتشال من الفورم) و`insWrap` انتقل جوه `secMoney`.
//   بقى الفحص: التأمين لسه متولّد وجوه القسم المقفول · الخطوات الستة موجودة · مفيش تعطيل ولا تغيير حساب.
//   سبب التحديث مش «الفحص كان صعب» — القديم كان بيقيس علاج قديم (الحذف) عكس القاعدة الحالية.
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
// بعد قرار 282219607: التأمين لسه متولّد (متشالش) وجوه القسم المقفول — مش لازم يكون في البلوك القديم
ok(/insWrap/.test(block) && /const insWrap = h\('div'/.test(SRC), 'حقل التأمين لسه متولّد ومكانه جوه القسم (مفيش حقل ضايع)');
ok(!/disabled: true/.test(block), 'الحقول مش متعطّلة — القيمة لسه بتتقرأ');
// الخطوات الستة (قرار 282219607): الحاويات موجودة والزينة بتتنقل بينها
ok(/const stepType = h\('div'/.test(SRC) && /stepGoods\.append\(secGoods, insWrap\)/.test(SRC), 'الطلب ٦ خطوات — والتأمين اتنقل لخطوة البضاعة (قرار 282219607)');
ok(/expenses/.test(SRC) && /insurance/.test(SRC), 'منطق الحساب (مصروفات/تأمين) زي ما هو');
console.log('\nui-127: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
