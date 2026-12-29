'use strict';
// test/public-track-privacy.test.js — الصفحة العامة /b/<كود التحقق>: الحالة والمسار بس.
// قرار محمد 300287763 (٢٩ ديسمبر ٢٠٢٦): تشيل اسم السواق ورقم اللوحة وأي بيانات عن السواق أو العربية.
// الخيار المنفّذ هنا = شيل اسم السواق بس (اللوحة لسه ظاهرة) — الخيار التاني (شيل اللوحة كمان) على فرع منفصل.
const fs = require('fs'), path = require('path');
let okc = 0, bad = 0;
const ok = (c, m, x) => { if (c) { okc++; console.log('✓ ok ' + m); } else { bad++; console.log('✗ FAIL ' + m + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
const i = S.indexOf('function trackPage');
const j = S.indexOf('\nfunction ', i + 10);
const body = S.slice(i, j > 0 ? j : i + 9000);
ok(i > 0, '١) الصفحة العامة موجودة (trackPage)');
ok(!/driver/i.test(body), '٢) مفيش أي إشارة للسواق في الصفحة العامة', (body.match(/driver[^\n]{0,40}/gi) || []).slice(0, 2));
ok(!/السائق/.test(body), '٣) مفيش كلمة «السائق» في الصفحة العامة');
ok(!/license_no/.test(body), '٤) مفيش رقم رخصة سواق في الصفحة العامة');
ok(/T\.plate/.test(body), '٥) اللوحة لسه بتظهر (الخيار أ)');
ok(/الشاحنة<\/div>/.test(body), '٦) عنوان الكارت بقى «الشاحنة» من غير «والسائق»');
const pi = S.indexOf("row2('السائق'");
ok(pi > 0 && /T\.driver && T\.driver\.name/.test(S.slice(pi, pi + 400)), '٧) البوليصة المطبوعة لسه فيها سطر السواق زي ما هو');
console.log('\nCOUNTER ok=' + okc + ' bad=' + bad);
process.exit(bad ? 1 : 0);
