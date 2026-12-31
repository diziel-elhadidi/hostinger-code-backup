'use strict';
// test/ui-001.test.js — UI-001
// العيب: بعد ١.٥ ثانية بيتحط فوق #/statement · #/contracts · #/reviews جدول صفوف وهمية
// (شركة الدلتا ١٢٥٠٠ ج · نقلات OP-2026-101) حتى لو الشاشة فيها بيانات حقيقية،
// وجملة «الشاشة فارغة فعلًا» وهي مش فاضية.
// ⚠️ التيست ده **أحمر عن قصد** من ٣١ ديسمبر ٢٠٢٦: بيقيس قاعدة «مفيش صفوف وهمية» قبل ١٤ ديسمبر.
//    يوم ٢٠٢٦-١٢-١٤ اتضاف عكسه في app.js:2870 «الشاشة الفاضية ما تتشالش — صفوف أمثلة بشارة واضحة».
//    **محتاج قرار محمد**: الصفوف ترجع ولا تتشال؟ (الملاحظة الأخطر: صفوف الأمثلة على كشف الحساب
//    فيها أرقام فلوس وهمية — ١٨٬٠٠٠ / ١٠٬٠٠٠ على #/statement). مش هيتصلح ولا هيتشال قبل القرار.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

ok(!/const DZ_SAMPLE_TBL = \{/.test(SRC), 'جدول الصفوف الوهمية (DZ_SAMPLE_TBL) اتشال من الكود');
ok(!/DZ_SAMPLE_TBL\[k\]/.test(SRC), 'مفيش أي كود بيقرا منه');
ok(!/dz-sample-tbl/.test(SRC.replace(/\/\/[^\n]*/g, '')), 'مفيش عنصر .dz-sample-tbl بيترسم');
ok(!/الشاشة فارغة فعلًا/.test(SRC.replace(/\/\/[^\n]*/g, '')), 'جملة «الشاشة فارغة فعلًا» مش بتتعرض');
ok(!/(contracts|reviews|statement): \[\[/.test(SRC), 'خريطة صفوف المثال (contracts/reviews/statement) اتشالت');
// الحالة الفاضية الحقيقية لازم تفضل
ok(/DZ_EMPTY_NOTE/.test(SRC), 'الحالة الفاضية الحقيقية لسه موجودة (DZ_EMPTY_NOTE)');
ok(/DZ_SAMPLE_API/.test(SRC) && /dzSampleBadge\(\)/.test(SRC), 'شارة «بيانات أمثلة» على بيانات السيرفر الحقيقية لسه موجودة');

console.log('\nui-001: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
