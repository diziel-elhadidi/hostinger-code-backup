'use strict';
// UI-180: صفحات SEO فيها «تسجيل الدخول» و«اطلب رحلة» للعميل/المورد — مش زرار /staff/ بس.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const seo = fs.readFileSync(path.join(__dirname, '..', 'seo.js'), 'utf8');
const head = seo.slice(seo.indexOf('<header class="sx-top">'), seo.indexOf('<header class="sx-top">') + 1600);
const menu = seo.slice(seo.indexOf('function menuHtml'), seo.indexOf('function menuHtml') + 1000);
console.log('UI-180 — دخول العميل من صفحات الموقع');
t(/href="\/\?login=1">تسجيل الدخول/.test(head), 'الهيدر فيه «تسجيل الدخول» للعميل');
t(/href="\/quote\.html">اطلب رحلة/.test(head), 'الهيدر فيه «اطلب رحلة»');
t(/href="\/staff\/">دخول لوحة التشغيل/.test(head), 'زرار الفريق لسه موجود');
t(/\['\/\?login=1', 'تسجيل الدخول'\]/.test(menu), 'قائمة الموبايل فيها «تسجيل الدخول»');
t(/\['\/quote\.html', 'اطلب رحلة'\]/.test(menu), 'قائمة الموبايل فيها «اطلب رحلة»');
t(/quote\.html/.test(seo), 'مسار طلب الرحلة موجود في الموقع');
t(!/href="\/login"/.test(seo), 'مفيش لينك لمسار /login غير موجود (كان هيرجع 404)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
