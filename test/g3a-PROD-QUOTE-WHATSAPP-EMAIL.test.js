'use strict';
// PROD-QUOTE-WHATSAPP-EMAIL — فوتر /terms: بيانات التواصل.
// (بريد info@diziel.com اختيار محمد بنفسه — مش عيب، ومش داخل الفحص.)
// العيب الحي: مفيش واتساب ولا تليفون في الفوتر، والعميل مش لاقي طريقة تواصل سريعة من صفحة الشروط.
const fs = require('node:fs'), path = require('node:path');
const T = fs.readFileSync(path.join(__dirname, '..', 'templates', 'legal', 'terms.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok PROD-QUOTE-WHATSAPP-EMAIL: ' + l); } else { fail++; console.log('x PROD-QUOTE-WHATSAPP-EMAIL: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const foot = (T.match(/<footer[\s\S]*?<\/footer>/i) || [''])[0];
ok('الصفحة فيها فوتر', foot.length > 0);
ok('الفوتر فيه رابط واتساب (wa.me)', /wa\.me\/\d+/.test(foot), foot.replace(/<[^>]+>/g, ' ').slice(0, 160));
ok('الفوتر فيه رقم تليفون', /01\d{9}|\+20\d{9,}/.test(foot), foot.replace(/<[^>]+>/g, ' ').slice(0, 160));
ok('رقم واتساب الشركة موجود في الصفحة كلها', /wa\.me\/\d+|whatsapp/i.test(T), 'مفيش واتساب في الصفحة');
ok('قسم التواصل (١٨) فيه وسيلة غير البريد', (() => { const i = T.indexOf('١٨. التواصل'); const seg = i > 0 ? T.slice(i, i + 600) : ''; return /wa\.me|واتساب|01\d{9}/.test(seg); })(), 'قسم التواصل فيه البريد بس');
console.log('g3a-PROD-QUOTE-WHATSAPP-EMAIL: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
