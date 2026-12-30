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
ok(!/T\.plate/.test(body), '٥) اللوحة مش ظاهرة (الخيار ب)');
ok(/الشاحنة<\/div>/.test(body), '٦) عنوان الكارت بقى «الشاحنة» من غير «والسائق»');
const pi = S.indexOf("row2('السائق'");
ok(pi > 0 && /T\.driver && T\.driver\.name/.test(S.slice(pi, pi + 400)), '٧) البوليصة المطبوعة لسه فيها سطر السواق زي ما هو');
// PUBLIC-TRACK-EXPIRY (قرار محمد 300294246): اللينك بيموت بعد تصفية الحسابات على كل الأطراف.
// الدالة بتتنفّذ من نص المصدر نفسه عشان التيست مايلمسش بيئة البيانات.
const m = S.match(/function publicLinkAlive\(op\) \{[\s\S]*?\n\}/);
ok(!!m, '٨) دالة publicLinkAlive موجودة في bol.js');
const alive = m ? new Function('return (' + m[0].replace('function publicLinkAlive', 'function') + ')')() : () => true;
const base = { invoiced: 21000, paid: 0, balance: 21000, settle_status: 'ناقص موافقة العميل', srem: 5000, settled: null };
ok(alive(Object.assign({}, base)) === true, '٩) قبل التصفية: اللينك شغال');
ok(alive(Object.assign({}, base, { paid: 21000, balance: 0 })) === true, '١٠) بعد تصفية العميل بس: اللينك لسه شغال');
ok(alive(Object.assign({}, base, { paid: 21000, balance: 0, settle_status: 'معتمد للصرف', srem: 0, settled: 'نعم' })) === false, '١١) بعد التلاتة مع بعض: اللينك ميت');
ok(alive(Object.assign({}, base, { paid: 21000, balance: 0, settle_status: 'معتمد للصرف', srem: 0, settled: null })) === true, '١٢) المورد خلص بس التسوية مش معتمدة: اللينك لسه شغال');
ok(/publicLinkAlive\(_op\)/.test(S), '١٣) صفحة التتبع بتستخدم الشرط وترجّع «اللينك انتهى»');
ok(/module\.exports = \{[^}]*publicLinkAlive/.test(S), '١٤) الدالة مصدّرة للتيست');
console.log('\nCOUNTER ok=' + okc + ' bad=' + bad);
process.exit(bad ? 1 : 0);
