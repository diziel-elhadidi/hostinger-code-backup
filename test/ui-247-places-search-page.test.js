'use strict';
// test/ui-247-places-search-page.test.js — UI-247
// العيب: شاشة «الأماكن» جدول واحد من غير بحث ولا ترقيم ولا فلتر نوع، ورقم جهة الاتصال نص عادي
// من غير tel: ولا dir=ltr.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf('async function pagePlaces(main) {');
const j = SRC.indexOf('async function pagePlacesHub(', i);
const fn = i > 0 && j > i ? SRC.slice(i, j) : '';
ok(fn.length > 300, 'شاشة الأماكن موجودة', fn.length);

// بحث
ok(/searchField\(\{ label: 'بحث في الأماكن'/.test(fn), 'فيه خانة بحث بليبل ظاهر');
ok(/S\.plq/.test(fn), 'البحث بيتخزن في حالة الشاشة');
ok(/r\.contact_phone/.test(fn) && /r\.address/.test(fn), 'البحث بيدوّر في الاسم والكود وجهة الاتصال والعنوان');

// فلتر نوع
ok(/const kinds = \[\.\.\.new Set\(rows\.map/.test(fn), 'أنواع الأماكن بتتجمع من البيانات نفسها');
ok(/S\.plkind/.test(fn), 'فلتر النوع بيتخزن');
ok(/كل الأنواع/.test(fn), 'فيه زر «كل الأنواع» لإلغاء الفلتر');

// ترقيم صفحات
ok(/const PER = 25;/.test(fn), 'صفحة = ٢٥ صف');
ok(/pageRows = list\.slice/.test(fn), 'الجدول بيعرض صفحة واحدة بس');
ok(/السابق/.test(fn) && /التالي/.test(fn), 'أزرار السابق/التالي');
ok(/مكان · صفحة/.test(fn), 'بيقول للزائر هو في أي صفحة');

// التليفون
ok(/href: 'tel:' \+ digits/.test(fn), 'رقم جهة الاتصال بقى رابط tel:');
ok(/dir: 'ltr'/.test(fn) && /unicode-bidi:isolate/.test(fn), 'الرقم معزول LTR فمش بيتقلب');
ok(/replace\(\/\[\^\+\\d\]\/g, ''\)/.test(fn), 'الرقم بيتنضّف قبل tel:');

// مفيش حاجة اتشالت
ok(/ناقص ترجمة/.test(fn) && /S\.plMissOnly/.test(fn), 'فلتر «ناقص ترجمة» لسه شغال');
ok(/placeForm\(null, draw\)/.test(fn) && /placeDocs\(r, draw\)/.test(fn), 'إضافة مكان ومستنداته زي ما هم');

console.log('\nui-247: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
