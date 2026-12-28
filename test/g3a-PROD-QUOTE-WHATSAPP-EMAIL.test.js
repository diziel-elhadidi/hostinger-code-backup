'use strict';
// PROD-QUOTE-WHATSAPP-EMAIL — فوتر /terms: عيبين حيين من فحص برود.
// المطلوب: بيانات التواصل على دومين الشركة (diziel.app) ورقم واتساب ظاهر في الفوتر.
const fs = require('node:fs'), path = require('node:path');
const T = fs.readFileSync(path.join(__dirname, '..', 'templates', 'legal', 'terms.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok PROD-QUOTE-WHATSAPP-EMAIL: ' + l); } else { fail++; console.log('x PROD-QUOTE-WHATSAPP-EMAIL: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
ok('مفيش بريد على دومين غلط diziel.com', !/@diziel\.com/.test(T), (T.match(/[a-z0-9._-]+@diziel\.[a-z]+/gi) || []).join(','));
ok('البريد على دومين الشركة diziel.app', /@diziel\.app/.test(T), (T.match(/[a-z0-9._-]+@diziel\.[a-z]+/gi) || []).join(','));
ok('روابط الصفحات على diziel.app', !/https:\/\/diziel\.com/.test(T), (T.match(/https:\/\/diziel\.com[^"]*/g) || []).slice(0, 3));
ok('الفوتر فيه رقم واتساب', /wa\.me\/|whatsapp/i.test(T), 'مفيش واتساب في الصفحة');
ok('الفوتر فيه رقم تليفون للتواصل', /01\d{9}|\+20\d{9,}/.test(T), 'مفيش رقم تليفون');
console.log('g3a-PROD-QUOTE-WHATSAPP-EMAIL: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
