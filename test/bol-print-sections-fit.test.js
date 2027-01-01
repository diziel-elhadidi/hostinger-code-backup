// BOL-PRINT-SECTIONS-FIT (٢٩ ديسمبر ٢٠٢٦): قسم ٥ «العربية والسائق» وقسم ٦ «التأمين والمسؤولية»
// كانوا بيتقصّوا في آخر صفحة ١ (صندوق ٢٩٠مم + overflow:hidden). التقسيم بقى قبل «العربية والسائق»،
// وصندوق الصفحة بقى min-height بدل height ثابت مع overflow:visible — فمفيش قسم يتقص.
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

ok(src.indexOf("String(h).includes('العربية والسائق')") >= 0, 'التقسيم بيبدأ عند «العربية والسائق»');
ok(/let splitAt = secs\.findIndex\(\(h\) => String\(h\)\.includes\('العربية والسائق'\)\)/.test(src), 'splitAt بيحسب من قسم ٥');
ok(src.indexOf('BOL-PRINT-SECTIONS-FIT') >= 0, 'تعليق السبب موجود');
// صندوق الصفحة: مفيش height ثابت ولا قص
ok(!/\.page\{width:210mm;height:290mm;/.test(src), 'مفيش height ثابت في .page');
ok(/\.page\{width:210mm;min-height:290mm;/.test(src), '.page بقى min-height');
ok(!/\.page\{width:210mm;min-height:290mm;[^}]*overflow:hidden/.test(src), 'مفيش overflow:hidden على .page');
ok(/\.page\{width:210mm;min-height:290mm;[^}]*overflow:visible\}/.test(src), 'overflow:visible على .page');
// الطباعة لسه بتفصل صفحات
// UJ-PRINT-01 (٣١ ديسمبر ٢٠٢٦) غيّر النية: مفيش «ورقة جديدة لكل صفحة» — الأقسام تكمّل بين الصفحتين،
//   واللي لسه محمي من التقطيع: صفوف الجداول والتوقيعات والبنود.
ok(!/break-after:page;page-break-after:always/.test(src), 'الطباعة: مفيش فتح ورقة جديدة لكل صفحة (UJ-PRINT-01)');
ok(/\.page\{height:auto !important;min-height:0;[^}]*break-after:auto;page-break-after:auto/.test(src), '.page في الطباعة ارتفاعه حسب المحتوى');
ok(/table\.t tr,\.money tr,\.sigs>div\{break-inside:avoid/.test(src), 'الصفوف والتوقيعات لسه مايتقطعوش');
ok(src.indexOf('break-inside:avoid') >= 0, 'الأقسام الحسّاسة لسه مايتقطعوش');
console.log('PASS bol-print-sections-fit (' + n + ' checks)');
