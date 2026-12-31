'use strict';
// test/ui-001.test.js — UI-001
// العيب: بعد ١.٥ ثانية بيتحط فوق #/statement · #/contracts · #/reviews جدول صفوف وهمية
// (شركة الدلتا ١٢٥٠٠ ج · نقلات OP-2026-101) حتى لو الشاشة فيها بيانات حقيقية،
// وجملة «الشاشة فارغة فعلًا» وهي مش فاضية.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// DEF-065 (٣١ ديسمبر ٢٠٢٦، قرار main): جدول الصفوف الوهمية **مقصود يفضل** — قاعدة محمد إن بيانات
// الديمو ظاهرة افتراضيًا على الشاشات (keep-all-screens-demo-data)، والشاشة الفاضية أسوأ من بيانات أمثلة.
// التوقعات القديمة (إزالة DZ_SAMPLE_TBL و.dz-sample-tbl وجملة «الشاشة فارغة فعلًا») اتشالت بقرار مكتوب،
// والشرطين المهمين اللي تحت (شارة «بيانات أمثلة» + الحالة الفاضية الحقيقية DZ_EMPTY_NOTE) زي ما هما.
ok(/DZ_SAMPLE_TBL/.test(SRC), 'جدول الأمثلة سايب بقرار مكتوب (بيانات الديمو ظاهرة افتراضيًا)');
ok(!/(contracts|reviews|statement): \[\[/.test(SRC), 'خريطة صفوف المثال (contracts/reviews/statement) اتشالت');
// الحالة الفاضية الحقيقية لازم تفضل
ok(/DZ_EMPTY_NOTE/.test(SRC), 'الحالة الفاضية الحقيقية لسه موجودة (DZ_EMPTY_NOTE)');
ok(/DZ_SAMPLE_API/.test(SRC) && /dzSampleBadge\(\)/.test(SRC), 'شارة «بيانات أمثلة» على بيانات السيرفر الحقيقية لسه موجودة');

console.log('\nui-001: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
