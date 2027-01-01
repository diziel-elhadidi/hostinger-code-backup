'use strict';
// TRUCK-TYPE-PICKER-WRONG-LIST-1230 (٣٠/١٢/٢٠٢٦): قايمة أنواع العربيات في شاشة الاختيار = السبعة المعتمدة عند محمد.
// الشاشة (public/app.js) بتقرا s.lists.truck_types من الإعدادات؛ الافتراضي هنا هو اللي بيظهر لما القايمة مش متسجلة.
const M = require('../meta');
const WANT = ['جامبو', 'مبردة', 'ستائر', 'جوانب', 'مسطح', 'كونتر صب', 'لوبيد'];
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };
const got = (M.DEFAULT_LISTS && M.DEFAULT_LISTS.truck_types) || [];
ok(JSON.stringify(got) === JSON.stringify(WANT), '١) القايمة الافتراضية = السبعة المعتمدة بالترتيب', got);
ok(got.length === 7, '٢) عدد الأنواع ٧ بالظبط', got.length);
for (const bad of ['فرداني', 'ديل', 'قلاب', 'توب', 'أخرى', 'رأس', 'نقل ربع']) ok(!got.includes(bad), '٣) مفيش نوع غير معتمد: ' + bad);
ok(M.truckTypesI18n(got).length === 7, '٤) الترجمة الإنجليزية بتشتغل على السبعة');
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
if (fail) process.exitCode = 1;
