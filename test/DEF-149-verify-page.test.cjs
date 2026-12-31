'use strict';
// ============================================================================
// test/DEF-149-verify-page.test.cjs — DEF-149 (UJ-LOAD-23-BOLVERIFY-ROUTE)
//   البند: البوليصة المطبوعة بتقول للعميل «افتح diziel.app/verify واكتب الرقم» — والصفحة مش موجودة.
//   الفحص: الصفحة موجودة، مربوطة في خريطة المسارات، بتنادي /api/bol-verify/<كود>،
//   وبتتعامل مع ٤٠٤ برسالة واضحة (مش ٥٠٠)، وبلا أي بيانات مالية أو أطراف.
//   node test/DEF-149-verify-page.test.cjs
// ============================================================================
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const root = path.join(__dirname, '..');

const pagePath = path.join(root, 'public', 'verify.html');
ok('DEF-149: صفحة /verify موجودة', fs.existsSync(pagePath));
const html = fs.existsSync(pagePath) ? fs.readFileSync(pagePath, 'utf8') : '';

ok('DEF-149: الصفحة بتنادي /api/bol-verify/<كود>', /\/api\/bol-verify\//.test(html));
ok('DEF-149: بتعرض رقم البوليصة', /(رقم البوليصة|verify_code)/.test(html));
ok('DEF-149: بتعرض النسخة', /(النسخة|version)/.test(html));
ok('DEF-149: بتعرض آخر تحديث/الحالة', /(آخر تحديث|latest)/.test(html));
ok('DEF-149: ٤٠٤ ليها رسالة واضحة مش ٥٠٠', /404/.test(html) && /(مفيش|غير موجود)/.test(html));
ok('DEF-149: مفيش عرض أسعار/هامش في الصفحة', !/(هامش|عمولة|سعر المورد|سعر العربية)/.test(html));

const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
ok('DEF-149: /verify مربوطة في خريطة المسارات', /pth === '\/verify'/.test(srv) && /\/verify\.html/.test(srv));
ok('DEF-149: الكود بييجي من المسار /verify/<كود> كمان (زي الـQR المطبوع)', /\/verify\\\//.test(html) && /location\.pathname/.test(html));
ok('DEF-149: خريطة المسارات بتقبل /verify/<كود>', /\^\\\/verify/.test(srv));
ok('DEF-149: الصفحة بتتحقق بالكود بس (بلا جلسة)', !/Authorization|localStorage\.getItem\('token'\)/.test(html));

console.log('DEF-149: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
