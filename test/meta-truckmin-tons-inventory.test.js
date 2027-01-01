'use strict';
// ============================================================================
// test/meta-truckmin-tons-inventory.test.js — DEF-TRUCKTYPE-MINTONS · جرد الحد الأدنى للفوترة
//   ١ يناير ٢٠٢٧ · محدَّث بنفس اليوم لـ PRICE-40T (قرار محمد: الفاتورة تحاسب بنفس الكمية اللي اتسعّرت)
// القاعدة: أرضية الفوترة = حمولة نوع العربية من truckcap (تريلا ٤٠ · جامبو ٨ · فرداني ٢٥/٣٣)،
//   وإعداد truck_type_min_tons يرفعها مش ينزّلها، والنوع غير المسعّر زي ما هو (صفر).
//   «دينا» اتشالت من النظام (١ يناير ٢٠٢٧) فمالهاش كود ولا أرضية.
//   node test/meta-truckmin-tons-inventory.test.js
// ============================================================================
const path = require('node:path');
const M = require(path.join(__dirname, '..', 'meta'));
const TC = require(path.join(__dirname, '..', 'typecode'));
const T = require(path.join(__dirname, '..', 'truckcap'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// ١) الجرد: كل كود نوع معروف — الأرضية = حمولته من truckcap (و٠ لو مالوش حمولة مسعّرة)
const rows = Object.keys(TC.LABELS).map((code) => ({ code, label: TC.LABELS[code], min: M.truckMinTons(TC.LABELS[code]) }));
for (const r of rows) {
  const want = +T.capacityTon(r.label) || 0;
  ok(r.min === want, `الجرد: «${r.label}» (${r.code}) ⇒ ${want}`, { got: r.min });
}

// ٢) الصيغ المشوّهة لنفس الكلمة — كلها نفس الأرضية
const FLOOR = M.truckMinTons('تريلا');
for (const v of ['ترلة', 'تريلا', 'تريلّة', 'ترلا', 'تريلاا', 'تريلا ١٨ متر', 'تريلا ستارة', ' تريلا ']) {
  ok(M.truckMinTons(v) === FLOOR, `«${v}» ⇒ ${FLOOR}`, M.truckMinTons(v));
}

// ٣) الفوترة: الكمية المحتسبة = الأرضية لو الحمولة أقل، والكمية لو أكبر
const CALC = M.CALCS[0];   // «بالوزن (طن)»
ok(M.billableQty({ calc: CALC, tons: 12, truck_type: 'تريلا' }) === FLOOR, 'billableQty: ١٢ طن على تريلا ⇒ الأرضية', M.billableQty({ calc: CALC, tons: 12, truck_type: 'تريلا' }));
ok(M.billableQty({ calc: CALC, tons: 45, truck_type: 'تريلا' }) === 45, 'billableQty: ٤٥ طن على تريلا ⇒ ٤٥', M.billableQty({ calc: CALC, tons: 45, truck_type: 'تريلا' }));
ok(M.billableQty({ calc: CALC, tons: 12, truck_type: 'تريلا مبردة' }) === FLOOR, 'billableQty: ١٢ طن على تريلا مبردة ⇒ الأرضية', M.billableQty({ calc: CALC, tons: 12, truck_type: 'تريلا مبردة' }));
ok(M.billableQty({ calc: CALC, tons: 5, truck_type: 'جامبو' }) === T.capacityTon('جامبو'), 'billableQty: ٥ طن على جامبو ⇒ حمولته', M.billableQty({ calc: CALC, tons: 5, truck_type: 'جامبو' }));
ok(M.billableQty({ calc: CALC, tons: 12, truck_type: 'جامبو' }) === 12, 'billableQty: ١٢ طن على جامبو ⇒ ١٢', M.billableQty({ calc: CALC, tons: 12, truck_type: 'جامبو' }));
ok(M.billableQty({ calc: CALC, tons: 12, truck_type: 'دينا' }) === 12, 'billableQty: نوع مش في النظام ⇒ الكمية زي ما هي', M.billableQty({ calc: CALC, tons: 12, truck_type: 'دينا' }));
ok(M.billableQty({ calc: M.CALCS[1], tons: 12, truck_type: 'تريلا' }) === 12, 'billableQty: حساب بالعدد مابيتأثرش بالأرضية', M.billableQty({ calc: M.CALCS[1], tons: 12, truck_type: 'تريلا' }));

// ٤) إعدادات الإدارة: بترفع الأرضية، مابتنزّلهاش
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'تريلا': FLOOR + 5 } }) === FLOOR + 5, 'الإعدادات أعلى ⇒ بترفع', M.truckMinTons('تريلا', { truck_type_min_tons: { 'تريلا': FLOOR + 5 } }));
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'ترلة': 22 } }) === FLOOR, 'الإعدادات أقل ⇒ مابتنزّلش', M.truckMinTons('تريلا', { truck_type_min_tons: { 'ترلة': 22 } }));
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'جامبو': 12 } }) === FLOOR, 'الإعدادات لأنواع تانية مابتطبقش على التريلا', M.truckMinTons('تريلا', { truck_type_min_tons: { 'جامبو': 12 } }));

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
