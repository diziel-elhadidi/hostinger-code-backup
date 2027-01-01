'use strict';
// test/ui-001.test.js — UI-001
// العيب: بعد ١.٥ ثانية بيتحط فوق #/statement · #/contracts · #/reviews جدول صفوف وهمية
// (شركة الدلتا ١٢٥٠٠ ج · نقلات OP-2026-101) حتى لو الشاشة فيها بيانات حقيقية،
// وجملة «الشاشة فارغة فعلًا» وهي مش فاضية.
//
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد عبر main): الجدول **يتشال** — صفوف مخترعة فوق بيانات حقيقية
// مش زي شاشة فاضية بصفوف أمثلة. ده بيلغي قرار الكوميت 8924f555 (DEF-065) اللي كان بيسيب الجدول.
// اللي بيفضل من قرار ١٤ ديسمبر: الشارة (dzSampleBadge) والحالة الفاضية الصادقة (DZ_EMPTY_NOTE)
// بتقول «مفيش بيانات حقيقية بعد».
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const CODE = SRC.replace(/\/\/[^\n]*/g, '');   // من غير التعليقات — التعليق مش كود بيترسم
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

ok(!/const DZ_SAMPLE_TBL/.test(CODE), 'الجدول مش موجود (DZ_SAMPLE_TBL اتشال)');
ok(!/dz-sample-tbl/.test(CODE), 'مفيش عنصر .dz-sample-tbl بيترسم');
ok(!/(contracts|reviews|statement): \[\[/.test(CODE), 'خريطة صفوف المثال (contracts/reviews/statement) اتشالت');
ok(!/شركة الدلتا للنقل/.test(CODE), 'اسم الشركة المخترع «شركة الدلتا للنقل» مش في الكود');
ok(!/الشاشة فارغة فعلًا/.test(CODE), 'الجملة الكاذبة «الشاشة فارغة فعلًا» مش بتتعرض');
// اللي بيفضل من قرار ١٤ ديسمبر — الشارة والحالة الفاضية الصادقة
ok(/مفيش بيانات حقيقية بعد/.test(CODE), 'الحالة الفاضية بتقول الحقيقة: مفيش بيانات حقيقية بعد');
ok(/DZ_EMPTY_NOTE/.test(CODE), 'الحالة الفاضية الحقيقية لسه موجودة (DZ_EMPTY_NOTE)');
ok(/dzSampleBadge\(\)/.test(CODE), 'شارة «بيانات غير حقيقية» لسه موجودة (dzSampleBadge)');
ok(/DZ_SAMPLE_API/.test(CODE) && /dzSampleBadge\(\)/.test(CODE), 'شارة «بيانات أمثلة» على بيانات السيرفر الحقيقية لسه موجودة');

console.log('\nui-001: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
