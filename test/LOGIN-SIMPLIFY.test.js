'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند «أبسط دخول ممكن + مراجعة كل حاجة مكعّبلة على المستخدم» (دخول الويب والبوابة):
// الخطوة الأساسية تبقى واحدة (رقم/اسم المستخدم + كلمة المرور + «متابعة»)، والخيارات النادرة تحت «خيارات تانية»،
// ورسايل الخطأ موحّدة (نص السيرفر زي ما هو، وبديل واضح لو السيرفر ما ردّش).
const fs = require('node:fs'), path = require('node:path');
const N = require('./_named')('LOGIN-SIMPLIFY');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
// شاشة الدخول كبيرة — بنفحص الملف كله (العلامات دي خاصة بيها)
const block = app;

N.ok(/function showLogin\(note\)/.test(app), '١) [بنيوي] شاشة الدخول موجودة');
N.ok(/h\('details', \{ class: 'dz-more'/.test(block), '٢) فيه بلوك «خيارات تانية» مقفول (details)');
N.ok(/h\('summary',[^)]*\), tr\('خيارات تانية'\)/.test(block) || /'خيارات تانية'/.test(block), '٣) عنوان البلوك «خيارات تانية»');
const details = (block.match(/h\('details'[\s\S]*?fgAddEmailBtn\)\)/) || [''])[0];
N.ok(/fgLink/.test(details) && /fgAddEmailBtn/.test(details), '٤) «نسيت كلمة المرور» وإضافة الإيميل جوّه «خيارات تانية»');
N.ok(!/fgLink,/.test(block.replace(/h\('details'[\s\S]*?fgAddEmailBtn\)\),/, '')), '٥) مفيش نسخة تانية من «نسيت كلمة المرور» بره البلوك');
N.ok(/googlePane/.test(block), '٦) زرار «الدخول بجوجل» لسه ظاهر (بديل الإيميل-كود — قرار ٢٩ ديسمبر)');
N.ok(/class: 'btn purple', onclick: go \}, 'متابعة'/.test(block), '٧) الخطوة الأساسية زرار واحد «متابعة»');
N.ok(/مش قادر أوصل للسيرفر — جرّب تاني/.test(block), '٨) رسالة خطأ واضحة لو السيرفر ما ردّش');
N.ok(/tr\(e\.message\)/.test(block), '٩) رسايل السيرفر بتمر على الترجمة (نفس النص في العربي والإنجليزي)');
N.ok(!/alert\(/.test(block), '١٠) مفيش alert() في شاشة الدخول (رسايل في الشاشة)');
N.done();
