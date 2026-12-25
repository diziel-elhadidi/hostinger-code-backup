'use strict';
// test/ui-115-legal-publish-confirm.test.js — UI-115
// العيب: نشر نسخة شروط جديدة كان بضغطة واحدة من غير تأكيد، مع إن النشر بيطلب قبول من كل المستخدمين
// (النسخة القديمة بتفضل محفوظة والجديدة بتحل محلها). والتعديل كان بيفتح prompt() بتاع المتصفح لنص الشروط كله.
// المطلوب: تأكيد بيقول النوع والجمهور والنسخة وإن الناس هيتطلب منهم القبول من جديد، وتعديل في نافذة حقيقية.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const a = SRC.indexOf('async function pageLegalDocs(main) {');
const b = SRC.indexOf('const LEGAL_ST_BG', 0) > 0 ? SRC.indexOf('async function pageLegalDocs(main) {') + 9000 : -1;
const page = SRC.slice(a, a + 9000);
ok(a > 0, 'شاشة النصوص القانونية موجودة');
ok(/askConfirm\(/.test(page), 'النشر بيسأل تأكيد');
const iP = page.indexOf("legal/' + x.id + '/publish'"), iC = page.indexOf('askConfirm');
ok(iC > 0 && iP > iC, 'التأكيد قبل نداء النشر (مش بعده)');
ok(/هيتطلب منهم القبول|القبول من جديد|يوافقوا من جديد/.test(page), 'رسالة التأكيد بتقول إن القبول هيتطلب من الناس من جديد');
ok(!/const t2 = prompt\(/.test(page) && !/const b2 = prompt\(/.test(page), 'التعديل مش بـ prompt() بتاع المتصفح');
ok(/textarea/.test(page), 'التعديل في نافذة فيها textarea للنص كله');
ok(/modal\(/.test(page), 'نافذة التعديل من مكوّن المودال');

console.log('\nui-115: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
