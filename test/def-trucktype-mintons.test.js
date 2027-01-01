'use strict';
// ============================================================================
// test/def-trucktype-mintons.test.js — DEF-TRUCKTYPE-MINTONS (١ يناير ٢٠٢٧)
// البند: meta.js كان بيطابق نوع العربية بمطابقة نص جزئية بمفتاح «ترلة»، و«تريلا» — الاسم
//   المستخدم في الفورمات والقوايم — مش بتطابقه ⇒ الحد الأدنى للفوترة (٣٠ طن) مش بيتطبق
//   على التريلا. أثر مالي مباشر: نقلة تريلا بـ١٢ طن بتتحاسب على ١٢ طن بدل ٣٠.
// قبل الإصلاح: truckMinTons('تريلا') = 0. بعد: 30.
//   node test/def-trucktype-mintons.test.js
// ============================================================================
const path = require('node:path');
const M = require(path.join(__dirname, '..', 'meta'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

ok(M.truckMinTons('ترلة') === 30, 'المفتاح الأصلي «ترلة» ⇒ ٣٠');
ok(M.truckMinTons('تريلا') === 30, '«تريلا» ⇒ ٣٠ (كان بيرجّع ٠ قبل الإصلاح)');
ok(M.truckMinTons('تريلّة') === 30, '«تريلّة» بالشدّة ⇒ ٣٠');
ok(M.truckMinTons('ترلا') === 30, '«ترلا» من غير ياء ⇒ ٣٠');
ok(M.truckMinTons('جامبو') === 0, '«جامبو» ⇒ ٠ زي ما هو');
ok(M.truckMinTons('دينا') === 0, '«دينا» ⇒ ٠ (مفيش حد أدنى)');
ok(M.truckMinTons('') === 0, 'فاضي ⇒ ٠');
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'تريلا': 25 } }) === 25, 'إعدادات الإدارة بمفتاح «تريلا» بتغلب');
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'ترلة': 22 } }) === 22, 'إعدادات الإدارة بمفتاح «ترلة» بتغلب');
ok(M.billableQty({ calc: M.CALCS[0], truck_type: 'تريلا', qty_plan: 12 }, {}) === 30, 'الفوترة: ١٢ طن على تريلا ⇒ ٣٠ (الحد الأدنى)');
ok(M.billableQty({ calc: M.CALCS[0], truck_type: 'تريلا', qty_plan: 45 }, {}) === 45, 'الفوترة: ٤٥ طن على تريلا ⇒ ٤٥');
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
