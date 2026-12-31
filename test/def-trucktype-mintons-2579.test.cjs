// 2579 · DEF-TRUCKTYPE-MINTONS — الحد الأدنى للفوترة «ترلة ٣٠ طن» ماكانش بيتطبق.
//   meta.js: TRUCK_MIN_TONS_DEFAULT = { 'ترلة': 30, 'جامبو': 0 } والمطابقة كانت indexOf حرفي،
//   وقايمة الأنواع (meta.js truck_types / truck_type_specs) بتكتب «تريلا» — فالمفتاح عمره ما طابق نوع.
//   النتيجة: نقلة تريلا ٢٠ طن كانت بتتحاسب على ٢٠ مش على ٣٠.
//   التيست بيقيس الدالة الحقيقية اللي التسعير بينادي عليها (M.billableQty / M.qtyInUnit — نفس اللي في server.js:885 و quotes.js:548).
const H = require('./_evharness').boot('def-trucktype-mintons-2579');
const M = require('../meta');
const ok = H.ok;
const TON = M.CALCS[0];   // «بالوزن (طن)» — الحساب اللي الحد الأدنى بيتطبق عليه

// ١) الثابت نفسه: النوع اللي في القايمة «تريلا …» لازم ياخد ٣٠
ok(M.truckMinTons('تريلا ستارة', {}) === 30, '«تريلا ستارة» ⇒ حد أدنى ٣٠ طن — الفعلي ' + M.truckMinTons('تريلا ستارة', {}));
ok(M.truckMinTons('تريلا جوانب (صندوق)', {}) === 30, '«تريلا جوانب (صندوق)» ⇒ ٣٠ — الفعلي ' + M.truckMinTons('تريلا جوانب (صندوق)', {}));
ok(M.truckMinTons('تريلا', {}) === 30, '«تريلا» لوحدها ⇒ ٣٠ — الفعلي ' + M.truckMinTons('تريلا', {}));
ok(M.truckMinTons('ترلة', {}) === 30, 'الإملاء القديم «ترلة» لسه شغال ⇒ ٣٠ — الفعلي ' + M.truckMinTons('ترلة', {}));

// ٢) مفيش تطبيق على الأنواع التانية (مافيش حد أدنى مفتعل)
for (const t of ['جامبو', 'دينا', 'نقل ربع', 'فرداني', 'رأس', 'ونش / رافعة', 'أخرى']) {
  ok(M.truckMinTons(t, {}) === 0, '«' + t + '» مفيش حد أدنى (٠) — الفعلي ' + M.truckMinTons(t, {}));
}

// ٣) الفوترة فعلًا: ٢٠ طن على تريلا = ٣٠ طن محتسبة، وعلى دينا = ٢٠
const tr = { calc: TON, truck_type: 'تريلا ستارة', tons: 20, qty_plan: 20 };
const dn = { calc: TON, truck_type: 'دينا', tons: 20, qty_plan: 20 };
ok(M.billableQty(tr, {}) === 30, 'الكمية المحتسبة لتريلا ٢٠ طن = ٣٠ — الفعلي ' + M.billableQty(tr, {}));
ok(M.billableQty(dn, {}) === 20, 'الكمية المحتسبة لدينا ٢٠ طن = ٢٠ — الفعلي ' + M.billableQty(dn, {}));
ok(M.qtyInUnit(tr, 'طن', {}) === 30, 'نفس الرقم من qtyInUnit (اللي server.js بيستخدمه في سعر الوحدة) — الفعلي ' + M.qtyInUnit(tr, 'طن', {}));
// ٤) الفلوس: سعر الوحدة ٥٠٠/طن ⇒ ٢٠ طن = ١٠٬٠٠٠ قبل، ٣٠ طن = ١٥٬٠٠٠ بعد
const unit = 500, before = unit * 20, after = unit * M.qtyInUnit(tr, 'طن', {});
ok(after === 15000 && before === 10000, 'سعر التريلا ٢٠ طن بسعر ٥٠٠/طن: كان ' + before + ' ⇒ بقى ' + after);

// ٥) حمولة أكبر من الحد الأدنى ماتتغيرش
ok(M.billableQty({ calc: TON, truck_type: 'تريلا ستارة', tons: 35, qty_plan: 35 }, {}) === 35, '٣٥ طن تريلا تفضل ٣٥ — الفعلي ' + M.billableQty({ calc: TON, truck_type: 'تريلا ستارة', tons: 35, qty_plan: 35 }, {}));
// ٦) حساب «بالعدد» مش متأثر بالحد الأدنى
ok(M.billableQty({ calc: M.CALCS[1], truck_type: 'تريلا ستارة', tons: 20, qty_plan: 20 }, {}) === 20, 'حساب بالعدد: الكمية زي ما هي (٢٠) — الفعلي ' + M.billableQty({ calc: M.CALCS[1], truck_type: 'تريلا ستارة', tons: 20, qty_plan: 20 }, {}));
// ٧) إعداد محمد من شاشة الإعدادات (truck_type_min_tons) لسه بيكسب على الافتراضي
ok(M.truckMinTons('تريلا ستارة', { truck_type_min_tons: { 'تريلا': 25 } }) === 25, 'إعداد ٢٥ طن من الإعدادات بياخد ٢٥ — الفعلي ' + M.truckMinTons('تريلا ستارة', { truck_type_min_tons: { 'تريلا': 25 } }));
ok(M.truckMinTons('تريلا ستارة', { truck_type_min_tons: { 'ترلة': 28 } }) === 28, 'إعداد بالمفتاح القديم «ترلة» ٢٨ بياخد ٢٨ — الفعلي ' + M.truckMinTons('تريلا ستارة', { truck_type_min_tons: { 'ترلة': 28 } }));

console.log('2579 MINTONS ' + JSON.stringify({ trailer_min: M.truckMinTons('تريلا ستارة', {}), jumbo_min: M.truckMinTons('جامبو', {}), billable_20t_trailer: M.billableQty(tr, {}), price_500_per_ton: { before: before, after: after } }));
H.done();
