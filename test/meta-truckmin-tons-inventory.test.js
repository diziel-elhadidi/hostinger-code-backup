'use strict';
// ============================================================================
// test/meta-truckmin-tons-inventory.test.js — DEF-TRUCKTYPE-MINTONS · جرد الحد الأدنى للفوترة
//   ١ يناير ٢٠٢٧
// القاعدة (محمد ٧ ديسمبر ٢٠٢٦): لكل نوع عربية حد أدنى للفوترة — التريلا ٣٠ طن.
// العيب: `truckMinTons` كان بيطابق مفتاح «ترلة» نصًّا، والأنواع المستخدمة فعلاً من typecode
//   هي «تريلا» و«تريلا ستارة»… — مفيش فيهم «ترلة» ⇒ الحد الأدنى بيرجّع صفر لكل التريلات.
//   أثر مالي: نقلة ١٢ طن على تريلا بتتحاسب على ١٢ بدل ٣٠.
// التيست ده بيثبت: كل أنواع التريلا (١٠ كودات) بتاخد ٣٠ · والباقي صفر زي ما كان ·
//   والإعدادات بتغلب مهما كانت صيغة مفتاحها · والفوترة نفسها (billableQty) بتطبّق الحد.
// القيم نفسها (٣٠ / ٠) مش بتتغير هنا — دي قرار محمد، التيست بيتأكد إنها بتتقرا وتتطبق.
//   node test/meta-truckmin-tons-inventory.test.js
// ============================================================================
const path = require('node:path');
const M = require(path.join(__dirname, '..', 'meta'));
const TC = require(path.join(__dirname, '..', 'typecode'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// ١) الجرد: كل كود نوع في typecode — التريلا وأخواتها ٣٠، والباقي صفر
const TRAILER_FAMILY = ['curtain', 'box', 'flatbed', 'tipper', 'reefer', 'container', 'lowbed', 'tanker', 'carcarrier', 'trailer'];
const rows = Object.keys(TC.LABELS).map((code) => ({ code, label: TC.LABELS[code], min: M.truckMinTons(TC.LABELS[code]) }));
for (const r of rows) {
  const want = TRAILER_FAMILY.includes(r.code) ? 30 : 0;
  ok(r.min === want, `الجرد: «${r.label}» (${r.code}) ⇒ ${want}`, { got: r.min });
}

// ٢) الصيغ القديمة/المشوّهة لنفس الكلمة — كلها نوع واحد
for (const v of ['ترلة', 'تريلا', 'تريلّة', 'ترلا', 'تريلاا', 'تريلا ١٨ متر', 'تريلا ستارة', ' تريلا ']) {
  ok(M.truckMinTons(v) === 30, `«${v}» ⇒ ٣٠`, M.truckMinTons(v));
}

// ٣) الفوترة نفسها: الكمية المحتسبة = الحد الأدنى لو الحمولة أقل منه
const CALC = M.CALCS[0];   // «بالوزن (طن)»
ok(M.billableQty({ calc: CALC, tons: 12, truck_type: 'تريلا' }) === 30, 'billableQty: ١٢ طن على تريلا ⇒ ٣٠', M.billableQty({ calc: CALC, tons: 12, truck_type: 'تريلا' }));
ok(M.billableQty({ calc: CALC, tons: 45, truck_type: 'تريلا' }) === 45, 'billableQty: ٤٥ طن على تريلا ⇒ ٤٥', M.billableQty({ calc: CALC, tons: 45, truck_type: 'تريلا' }));
ok(M.billableQty({ calc: CALC, tons: 12, truck_type: 'تريلا مبردة' }) === 30, 'billableQty: ١٢ طن على تريلا مبردة ⇒ ٣٠', M.billableQty({ calc: CALC, tons: 12, truck_type: 'تريلا مبردة' }));
ok(M.billableQty({ calc: CALC, tons: 12, truck_type: 'جامبو' }) === 12, 'billableQty: ١٢ طن على جامبو ⇒ ١٢ (مفيش حد أدنى)', M.billableQty({ calc: CALC, tons: 12, truck_type: 'جامبو' }));
ok(M.billableQty({ calc: CALC, tons: 12, truck_type: 'دينا' }) === 12, 'billableQty: ١٢ طن على دينا ⇒ ١٢', M.billableQty({ calc: CALC, tons: 12, truck_type: 'دينا' }));
ok(M.billableQty({ calc: M.CALCS[1], tons: 12, truck_type: 'تريلا' }) === 12, 'billableQty: حساب بالعدد مابيتأثرش بالحد الأدنى', M.billableQty({ calc: M.CALCS[1], tons: 12, truck_type: 'تريلا' }));

// ٤) إعدادات الإدارة بتغلب — بأي صيغة مفتاح
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'تريلا': 25 } }) === 25, 'الإعدادات بمفتاح «تريلا» ⇒ ٢٥', M.truckMinTons('تريلا', { truck_type_min_tons: { 'تريلا': 25 } }));
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'ترلة': 22 } }) === 22, 'الإعدادات بمفتاح «ترلة» ⇒ ٢٢', M.truckMinTons('تريلا', { truck_type_min_tons: { 'ترلة': 22 } }));
ok(M.truckMinTons('تريلا', { truck_type_min_tons: { 'جامبو': 12 } }) === 0, 'الإعدادات لأنواع تانية مابتطبقش على التريلا', M.truckMinTons('تريلا', { truck_type_min_tons: { 'جامبو': 12 } }));

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
