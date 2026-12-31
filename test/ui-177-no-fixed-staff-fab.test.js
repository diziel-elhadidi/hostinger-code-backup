'use strict';
// UI-177: مفيش زرار ثابت فوق الصفحة بره #app — اللينك بقى جوه المحتوى وبيختفي مع الـSPA.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const seo = fs.readFileSync(path.join(__dirname, '..', 'seo.js'), 'utf8');
console.log('UI-177 — مفيش زرار عايم بره التطبيق');
t(!/dz-login-fab/.test(seo), 'الزرار العايم القديم اتشال');
t(!/position:fixed;top:22px;left:20px/.test(seo), 'مفيش عنصر ثابت في الزاوية فوق');
t(!/z-index:2147483000/.test(seo) || !/href="\/staff\/"[^>]*z-index:2147483000/.test(seo), 'مفيش z-index عملاق فوق كل حاجة للينك');
t(/dz-ssr-staff/.test(seo), 'اللينك بقى جوه محتوى الصفحة');
t(/<div id="app"><div class="dz-ssr-staff"[^>]*>[\s\S]{0,400}?<\/div>\$\{s\.html\}<\/div>/.test(seo), 'اللينك جوه #app — يعني الـSPA بيستبدله فمابيفضلش ظاهر');
t(/href="\/staff\/"/.test(seo), 'لينك لوحة التشغيل لسه موجود للفريق (مفيش ميزة اتشالت)');
t(/للفريق/.test(seo), 'اللينك مكتوب عليه إنه للفريق عشان العميل مايدخلوش بالغلط');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
