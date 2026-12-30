// UJ-DIESEL-MIN-PCT — مواصفة محمد ٢٨ ديسمبر (٣:٠٧–٣:١٠ م):
//   العربية بسعرها المسجّل بالظبط · الوكيل ٢٪ × P · التأمين نسبة × P في بند محجوز (صفر تجريبي) · ديزل = الباقي.
//   الإداري ٣٪ × P فوق. **حد أدنى لنصيب ديزل = ٨٪ من P** — لو أقل: الطلب يكمل، تحذير + تسجيل مين كمّل. مفيش منع.
const H = require('./_evharness').boot('ujv-diesel-min-pct');
const D = H.D, PL = require('../pricelayer'), TS = require('../tripsplit');
const assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
const P = 61500;
// ١) المرجع: مورد ٤٩٥٠٠ ⇒ ديزل ١٠٧٧٠ (١٧٫٥٪) ⇒ فوق الـ٨٪ ⇒ مفيش تحذير
const ref = PL.splitPrice(P, 'single', 49500, 0, null, { operation: 'OP-REF', by: 'tester' });
assert.strictEqual(r2(ref.cost_budget), 49500, 'العربية سعرها بالظبط ٤٩٥٠٠ — الفعلي ' + ref.cost_budget);
assert.strictEqual(r2(ref.agent), 1230, 'الوكيل ٢٪ × ٦١٥٠٠ = ١٢٣٠');
assert.strictEqual(r2(ref.dizel_take), 10770, 'ديزل = الباقي ١٠٧٧٠');
assert.strictEqual(r2(ref.admin), 1845, 'الإداري ٣٪ فوق = ١٨٤٥');
assert.strictEqual(r2(ref.cost_budget + ref.agent + ref.dizel_take), P, 'التلاتة = سعر العميل');
assert.strictEqual(ref.warn_min_diesel, null, 'المرجع: مفيش تحذير حد أدنى (١٧٫٥٪ > ٨٪)');
// ٢) سعر عربية عالي ⇒ ديزل أقل من ٨٪ ⇒ تحذير + الطلب بيكمل + صف تدقيق بمين كمّل
// تصحيح main ٣:٣٠م: نصيب ديزل = الباقي + الإداري ⇒ على ٥٦٠٠٠ صار ٤٢٧٠+١٨٤٥ = ٦١١٥ = ٩٫٩٪ ⇒ مفيش تحذير
const hi = PL.splitPrice(P, 'single', 58000, 0, null, { operation: 'OP-HI', by: 'owner_test' });
const minAmt = r2(P * 0.08);
assert.strictEqual(r2(hi.cost_budget), 58000, 'العربية سعرها المسجّل ٥٨٠٠٠');
assert.strictEqual(r2(hi.dizel_take), 2270, 'الباقي = ٦١٥٠٠ − ٥٨٠٠٠ − ١٢٣٠ = ٢٢٧٠ — الفعلي ' + hi.dizel_take);
assert.ok(r2(hi.dizel_take + hi.admin) < minAmt, 'نصيب ديزل (٢٢٧٠+١٨٤٥=٤١١٥) أقل من الحد ٤٩٢٠');
assert.ok(hi.warn_min_diesel, 'فيه تحذير DIESEL_BELOW_MIN');
assert.strictEqual(hi.warn_min_diesel.code, 'DIESEL_BELOW_MIN', 'الكود');
assert.strictEqual(r2(hi.warn_min_diesel.min_amount), minAmt, 'الحد الأدنى ٤٩٢٠ — الفعلي ' + hi.warn_min_diesel.min_amount);
assert.strictEqual(r2(hi.warn_min_diesel.shortfall), r2(minAmt - 4115), 'النقص ٨٠٥ — الفعلي ' + hi.warn_min_diesel.shortfall);
assert.strictEqual(hi.warn_min_diesel.by, 'owner_test', 'مين كمّل مسجّل في التحذير');
assert.strictEqual(r2(hi.warn_min_diesel.dizel_take), 4115, 'التحذير بيقيس الباقي + الإداري = ٤١١٥ — الفعلي ' + hi.warn_min_diesel.dizel_take);
assert.strictEqual(r2(hi.warn_min_diesel.dizel_remainder), 2270, 'والباقي لوحده ٢٢٧٠ مسجّل في التحذير');
assert.strictEqual(r2(hi.cost_budget + hi.agent + hi.dizel_take), P, 'الطلب بيكمل — التلاتة لسه = سعر العميل (مفيش منع)');
const aud = D.db.prepare("SELECT * FROM audit WHERE action='diesel_below_min' ORDER BY id DESC LIMIT 1").get();
assert.ok(aud, 'التحذير اتسجل في اللوج');
assert.strictEqual(String(aud.user), 'owner_test', 'اللوج فيه مين كمّل — الفعلي ' + (aud && aud.user));
// ٣) التأمين نسبة × P في بند محجوز — مش على العربية ولا على ديزل لوحده (بيتخصم من الباقي)
D.setSetting('insurance_pct', 0.02); D.bump();
const wi = PL.splitPrice(P, 'single', 49500, 0, null, { operation: 'OP-INS', by: 'tester' });
assert.strictEqual(r2(wi.insurance_reserved), 1230, 'التأمين ٢٪ × ٦١٥٠٠ = ١٢٣٠ بند محجوز — الفعلي ' + wi.insurance_reserved);
assert.strictEqual(r2(wi.cost_budget), 49500, 'التأمين مابيلمسش العربية');
assert.strictEqual(r2(wi.dizel_take), 9540, 'ديزل = ٦١٥٠٠ − ٤٩٥٠٠ − ١٢٣٠ − ١٢٣٠ = ٩٥٤٠ — الفعلي ' + wi.dizel_take);
D.setSetting('insurance_pct', 0); D.bump();
// ٣-ب) حالات التصحيح من main ٣:٣٠م: P=10000 · عربية 9200 ⇒ ٦٪+٣٪=٩٪ ⇒ مفيش تحذير · عربية 9500 ⇒ ٣٪+٣٪=٦٪ ⇒ تحذير
const c1 = PL.splitPrice(10000, 'single', 9200, 0, null, { operation: 'OP-C1', by: 't' });
assert.strictEqual(r2(c1.dizel_take), 600, 'الباقي ٦٠٠ — الفعلي ' + c1.dizel_take);
assert.strictEqual(r2(c1.admin), 300, 'الإداري ٣٠٠');
assert.strictEqual(c1.warn_min_diesel, null, '٦٠٠+٣٠٠ = ٩٠٠ = ٩٪ ⇒ مفيش تحذير — الفعلي ' + JSON.stringify(c1.warn_min_diesel && c1.warn_min_diesel.dizel_take));
const c2 = PL.splitPrice(10000, 'single', 9500, 0, null, { operation: 'OP-C2', by: 't' });
assert.ok(c2.warn_min_diesel, '٣٠٠+٣٠٠ = ٦٠٠ = ٦٪ ⇒ تحذير');
assert.strictEqual(r2(c2.warn_min_diesel.dizel_take), 600, 'النصيب المحسوب ٦٠٠ — الفعلي ' + c2.warn_min_diesel.dizel_take);
assert.strictEqual(r2(c2.cost_budget + c2.agent + c2.dizel_take), 10000, 'الطلب بيكمل — التلاتة = ١٠٠٠٠');
// ٤) النسب من الإعدادات (حد أدنى + وكيل)
D.setSetting('min_diziel_pct', 0.25); D.bump();
const m2 = PL.splitPrice(P, 'single', 49500, 0, null, { operation: 'OP-M2', by: 'tester' });
assert.ok(m2.warn_min_diesel, 'بحد أدنى ٢٥٪ التحذير بيظهر على المرجع كمان');
assert.strictEqual(r2(m2.warn_min_diesel.min_amount), r2(P * 0.25), 'الحد الأدنى من الإعداد = ١٥٣٧٥');
D.setSetting('min_diziel_pct', 0.08); D.bump();
console.log('UJ-DIESEL-MIN-PCT PASS ' + JSON.stringify({ ref: { truck: r2(ref.cost_budget), agent: r2(ref.agent), diesel: r2(ref.dizel_take), admin: r2(ref.admin), share_pct: r2((ref.dizel_take + ref.admin) / P * 100), warn: ref.warn_min_diesel }, c1: { share: r2(c1.dizel_take + c1.admin), warn: !!c1.warn_min_diesel }, c2: { share: r2(c2.dizel_take + c2.admin), warn: !!c2.warn_min_diesel }, high_truck: { truck: r2(hi.cost_budget), diesel: r2(hi.dizel_take), min: r2(hi.warn_min_diesel.min_amount), shortfall: r2(hi.warn_min_diesel.shortfall), by: hi.warn_min_diesel.by, proceeds: r2(hi.cost_budget + hi.agent + hi.dizel_take) }, insured: { reserved: r2(wi.insurance_reserved), diesel: r2(wi.dizel_take) } }));
H.done(null, { pass: 30 });
