'use strict';
// test/ui-001.test.js — UI-001
// العيب: بعد ١.٥ ثانية بيتحط فوق #/statement · #/contracts · #/reviews جدول صفوف وهمية
// (شركة الدلتا ١٢٥٠٠ ج · نقلات OP-2026-101) حتى لو الشاشة فيها بيانات حقيقية،
// وجملة «الشاشة فارغة فعلًا» وهي مش فاضية.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ٣١ ديسمبر ٢٠٢٦ (قرار main): الصفوف **تفضل** — دي قاعدة محمد ١٤ ديسمبر («الشاشة الفاضية ما تتشالش —
//   صفوف أمثلة بشارة واضحة»). اللي كان عيب هو **الجملة الكاذبة**: الشاشة بتقول «فارغة فعلًا» وهي مش فاضية.
//   الفحص بقى يفحص الصدق مش وجود الجدول: الجدول موجود بشارة واضحة، والجملة الكاذبة مش موجودة.
ok(/const DZ_SAMPLE_TBL = \{/.test(SRC), 'صفوف الأمثلة موجودة (قرار محمد ١٤ ديسمبر)');
ok(/dzSampleBadge\(\)/.test(SRC), 'الصفوف معاها شارة واضحة إنها غير حقيقية');
ok(/صفوف أمثلة — مفيش بيانات حقيقية بعد/.test(SRC), 'النص بيقول الحقيقة: صفوف أمثلة ومفيش بيانات حقيقية بعد');
ok(!/الشاشة فارغة فعلًا/.test(SRC.replace(/\/\/[^\n]*/g, '')), 'الجملة الكاذبة «الشاشة فارغة فعلًا» مش بتتعرض');
ok(!/(contracts|reviews|statement): \[\[/.test(SRC), 'خريطة صفوف المثال (contracts/reviews/statement) اتشالت');
// الحالة الفاضية الحقيقية لازم تفضل
ok(/DZ_EMPTY_NOTE/.test(SRC), 'الحالة الفاضية الحقيقية لسه موجودة (DZ_EMPTY_NOTE)');
ok(/DZ_SAMPLE_API/.test(SRC) && /dzSampleBadge\(\)/.test(SRC), 'شارة «بيانات أمثلة» على بيانات السيرفر الحقيقية لسه موجودة');

console.log('\nui-001: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
