'use strict';
// test/ui-001.test.js — UI-001
// العيب الأصلي: بعد ١.٥ ثانية بيتحط فوق #/statement · #/contracts · #/reviews جدول صفوف وهمية
// (شركة الدلتا ١٢٥٠٠ ج · نقلات OP-2026-101) حتى لو الشاشة فيها بيانات حقيقية،
// وجملة «الشاشة فارغة فعلًا» وهي مش فاضية.
//
// قرار محمد ١٤ ديسمبر ٢٠٢٦ (تعليق في public/app.js قبل DZ_SAMPLE_TBL):
//   «الشاشة الفاضية ما تتشالش — صفوف أمثلة بشارة واضحة»
// يعني القرار مش «شيل الجدول»، القرار «سيب الجدول بشارة، وما تحطّهوش فوق بيانات حقيقية».
// التيست ده اتحدّث على القرار ده (كان بيطالب بشيل الجدول — قاعدة انعكست).
// الجزء التاني من العيب (الحقن فوق بيانات حقيقية) لسه مقيس هنا واتصلّح في الكود.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ١) القرار الحالي: صفوف المثال باقية
ok(/const DZ_SAMPLE_TBL = \{/.test(SRC), 'صفوف المثال باقية بقرار ١٤ ديسمبر (DZ_SAMPLE_TBL موجود)');
ok(/dzSampleBadge\(\)/.test(SRC), 'صفوف المثال بشارة واضحة (dzSampleBadge)');
ok(/صفوف أمثلة لعرض شكلها، وليست بيانات حقيقية ولا تُحفظ/.test(SRC), 'الصفوف معلَّمة إنها أمثلة ومش بتتحفظ');

// ٢) العيب الحقيقي: الحقن فوق بيانات حقيقية — لازم حارس قبل m.prepend(wrap)
const iTbl = SRC.indexOf('const DZ_SAMPLE_TBL = {');
const iPre = SRC.indexOf('m.prepend(wrap)', iTbl);
const guard = SRC.slice(iTbl, iPre > 0 ? iPre : iTbl + 3000);
ok(iTbl > 0 && iPre > iTbl, 'لقينا موضع حقن صفوف المثال');
ok(/m\.querySelector\('table tbody tr'\)/.test(guard), 'فيه حارس: لو الجدول فيه صفوف حقيقية مايحقنش');
ok(/m\.querySelector\('\.kcard'\)/.test(guard), 'فيه حارس: لو فيه كارت بيانات حقيقية مايحقنش');
const iGuard = SRC.indexOf("m.querySelector('table tbody tr')", iTbl);
ok(iGuard > iTbl && iPre > iGuard, 'الحارس بيسبق الحقن (مش بعده)', 'guard=' + iGuard + ' prepend=' + iPre);

// ٣) الحالة الفاضية الحقيقية والحقن من السيرفر لسه موجودين
ok(/DZ_EMPTY_NOTE/.test(SRC), 'الحالة الفاضية الحقيقية لسه موجودة (DZ_EMPTY_NOTE)');
ok(/DZ_SAMPLE_API/.test(SRC), 'شارة «بيانات أمثلة» على بيانات السيرفر الحقيقية لسه موجودة');
ok(!/api\('[^']*',\s*\{\s*method:\s*'POST'[^)]*DZ_SAMPLE_TBL/.test(SRC), 'صفوف المثال مش بتتبعت للسيرفر (عرض بس)');

console.log('\nui-001: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
