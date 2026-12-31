'use strict';
// UI-193: فيه صفحة «تواصل معنا» على الموقع، والمورد اللي اتعطل في التسجيل له طريق.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const seo = fs.readFileSync(path.join(__dirname, '..', 'seo.js'), 'utf8');
const i = seo.indexOf('function contactPage(base)');
const body = i >= 0 ? seo.slice(i, seo.indexOf('function faqPage', i)) : '';
console.log('UI-193 — صفحة تواصل');
t(i >= 0, 'فيه دالة صفحة تواصل');
t(/if \(p === '\/contact'\)/.test(seo), 'المسار /contact مسجّل');
t(/تعطّل في التسجيل/.test(body), 'فيها حالة «اتعطل في التسجيل» للمورد');
t(/waLink\(/.test(body), 'قناة واتساب حقيقية');
t(/mailto:/.test(body), 'قناة إيميل');
t(/\/quote\.html/.test(body) && /\/track/.test(body), 'بتوجّه لطلب عرض سعر والتتبع');
t(/\['\/contact', 'تواصل معنا'\]/.test(seo), 'لينك «تواصل معنا» في قائمة الموقع');
t(/href="\/contact"/.test(seo), 'لينك «تواصل معنا» في الفوتر');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
