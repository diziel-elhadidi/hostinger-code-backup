'use strict';
// PROD-QUOTE-WHATSAPP-EMAIL — فوتر /terms: بيانات التواصل.
// قرار محمد (رسالة 282487067 بند ٣، ٢٨ ديسمبر ٢٠٢٦): «info@diziel.com بس — مفيش موبايل ولا واتساب».
// يعني السلوك الصح = بريد الشركة موجود، ومفيش أي رقم موبايل أو رابط واتساب في الصفحة.
// (قبل القرار ده كان الفحص بيطلب واتساب/تليفون — القرار عكسه فاتقلب الفحص.)
const fs = require('node:fs'), path = require('node:path');
const T = fs.readFileSync(path.join(__dirname, '..', 'templates', 'legal', 'terms.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok PROD-QUOTE-WHATSAPP-EMAIL: ' + l); } else { fail++; console.log('x PROD-QUOTE-WHATSAPP-EMAIL: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const foot = (T.match(/<footer[\s\S]*?<\/footer>/i) || [''])[0];
const txt = T.replace(/<[^>]+>/g, ' ');
ok('الصفحة فيها فوتر', foot.length > 0);
// البريد بيتطبع في قسم التواصل (١٨) — الفوتر مكتوب فيه اسم الشركة والعنوان ورابط حذف الحساب بس
ok('الصفحة فيها بريد الشركة info@diziel.com', /info@diziel\.com/i.test(T), txt.slice(0, 120));
ok('الفوتر مافيهوش وسيلة تواصل غير البريد', !/wa\.me|واتساب/i.test(foot), foot.replace(/<[^>]+>/g, ' ').slice(0, 160));
ok('الفوتر مافيهوش رابط واتساب (wa.me)', !/wa\.me\/\d+/i.test(foot), (foot.match(/wa\.me\/\d+/i) || [''])[0]);
ok('الفوتر مافيهوش رقم موبايل', !/01\d{9}|\+20\d{9,}/.test(foot), (foot.match(/01\d{9}|\+20\d{9,}/) || [''])[0]);
ok('الصفحة كلها مافيهاش واتساب ولا رقم موبايل', !/wa\.me\/\d+|01\d{9}|\+20\d{9,}/i.test(txt), (txt.match(/wa\.me\/\d+|01\d{9}|\+20\d{9,}/i) || [''])[0]);
ok('قسم التواصل (١٨) بيوجّه على البريد', (() => { const i = T.indexOf('١٨. التواصل'); const seg = i > 0 ? T.slice(i, i + 600) : ''; return i > 0 && /info@diziel\.com/i.test(seg) && !/wa\.me|واتساب|01\d{9}/.test(seg); })(), 'قسم التواصل مش على البريد');
console.log('g3a-PROD-QUOTE-WHATSAPP-EMAIL: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
