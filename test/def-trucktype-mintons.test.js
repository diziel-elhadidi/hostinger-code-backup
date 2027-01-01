'use strict';
// ============================================================================
// test/def-trucktype-mintons.test.js — DEF-TRUCKTYPE-MINTONS (١ يناير ٢٠٢٧)
//   محدَّث بنفس اليوم لـ PRICE-40T (قرار محمد: الفاتورة تحاسب بنفس الكمية اللي اتسعّرت)
// القاعدة الجديدة: أرضية الفوترة = حمولة نوع العربية من truckcap (نفس الرقم اللي السعر
//   بيتحسب عليه). إعداد truck_type_min_tons بقى **يرفع** الأرضية مش ينزّلها.
//   «دينا» اتشالت من النظام (قرار محمد ١ يناير ٢٠٢٧) — مالهاش كود ومفيش أرضية.
//   node test/def-trucktype-mintons.test.js
// ============================================================================
const path = require('node:path');
const M = require(path.join(__dirname, '..', 'meta'));
const T = require(path.join(__dirname, '..', 'truckcap'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const FLOOR = M.truckMinTons('تريلا');

// ١) كل صيغة لنفس الكلمة بتوصل لنفس الأرضية (حمولة النوع)
for (const v of ['ترلة', 'تريلا', 'تريلّة', 'ترلا', 'تريلا ستارة', 'تريلا مبردة']) {
  ok(M.truckMinTons(v) === FLOOR, `«${v}» ⇒ ${FLOOR}`, M.truckMinTons(v));
}
ok(FLOOR === T.capacityTon('تريلا'), 'الأرضية = حمولة النوع من truckcap بالحرف', { floor: FLOOR, cap: T.capacityTon('تريلا') });

// ٢) أنواع تانية: أرضيتها = حمولتها، وغير المسعّر = صفر
ok(M.truckMinTons('جامبو') === T.capacityTon('جامبو'), '«جامبو» ⇒ حمولته', M.truckMinTons('جامبو'));
ok(M.truckMinTons('رأس') === 0, '«رأس» غير مسعّرة ⇒ ٠');
ok(M.truckMinTons('دينا') === 0, '«دينا» اتشالت من النظام ⇒ ٠');
ok(M.truckMinTons('') === 0, 'فاضي ⇒ ٠');

// ٣) السلوك الجديد للإعداد: يرفع الأرضية، مابينزّلهاش (مش مربوط برقم)
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'تريلا': 25 } }) === FLOOR, 'إعداد أقل من الأرضية ⇒ الأرضية زي ما هي');
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'ترلة': 22 } }) === FLOOR, 'إعداد أقل بمفتاح قديم ⇒ الأرضية زي ما هي');
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'تريلا': FLOOR + 5 } }) === FLOOR + 5, 'إعداد أعلى ⇒ بيرفع الأرضية');
ok(M.truckMinTons('جامبو', { truck_type_min_tons: { 'جامبو': 3 } }) === T.capacityTon('جامبو'), 'إعداد أقل للجامبو مابينزّلش حمولته');

// ٤) الفوترة نفسها بتتبع الأرضية
const CALC = M.CALCS[0];
ok(M.billableQty({ calc: CALC, truck_type: 'تريلا', qty_plan: 12 }) === FLOOR, 'الفوترة: ١٢ طن على تريلا ⇒ الأرضية');
ok(M.billableQty({ calc: CALC, truck_type: 'تريلا', qty_plan: FLOOR + 5 }) === FLOOR + 5, 'الفوترة: فوق الأرضية ⇒ الكمية زي ما هي');
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
