'use strict';
// UI-196: قرار محمد ٢١ ديسمبر — مفيش مكالمات تليفون في ديزل، ولا روابط tel: في صفحات الموقع.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const seo = fs.readFileSync(path.join(__dirname, '..', 'seo.js'), 'utf8');
console.log('UI-196 — مفيش روابط tel:');
t(!/href: 'tel:/.test(app), 'مفيش لينك tel: في التطبيق');
t(!/return d \? 'tel:'/.test(app), 'دالة telHref مابقتش ترجع رابط tel:');
t(/const tel = '';/.test(app), 'شريط الموبايل/الفوتر مابقتش تحط رابط اتصال');
t(!/href="tel:/.test(seo) && !/tel:/.test(seo), 'صفحات الموقع (SEO) مفيهاش tel:');
t(/waLink\(x\.phone/.test(app), 'التواصل مع العميل بقى واتساب');
t(/waLink\(num/.test(app), 'زرار التواصل العام لسه واتساب (مفيش ميزة اتشالت)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
