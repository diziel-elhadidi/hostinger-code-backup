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
const hi = PL.splitPrice(P, 'single', 56000, 0, null, { operation: 'OP-HI', by: 'owner_test' });
const minAmt = r2(P * 0.08);
assert.strictEqual(r2(hi.cost_budget), 56000, 'العربية سعرها المسجّل ٥٦٠٠٠');
assert.strictEqual(r2(hi.dizel_take), 4270, 'ديزل = ٦١٥٠٠ − ٥٦٠٠٠ − ١٢٣٠ = ٤٢٧٠ (٦٫٩٪) — الفعلي ' + hi.dizel_take);
assert.ok(hi.dizel_take < minAmt, 'ديزل أقل من الحد الأدنى ' + minAmt);
assert.ok(hi.warn_min_diesel, 'فيه تحذير DIESEL_BELOW_MIN');
assert.strictEqual(hi.warn_min_diesel.code, 'DIESEL_BELOW_MIN', 'الكود');
assert.strictEqual(r2(hi.warn_min_diesel.min_amount), minAmt, 'الحد الأدنى ٤٩٢٠ — الفعلي ' + hi.warn_min_diesel.min_amount);
assert.strictEqual(r2(hi.warn_min_diesel.shortfall), r2(minAmt - 4270), 'النقص ٦٥٠ — الفعلي ' + hi.warn_min_diesel.shortfall);
assert.strictEqual(hi.warn_min_diesel.by, 'owner_test', 'مين كمّل مسجّل في التحذير');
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
// ٤) النسب من الإعدادات (حد أدنى + وكيل)
D.setSetting('min_diziel_pct', 0.25); D.bump();
const m2 = PL.splitPrice(P, 'single', 49500, 0, null, { operation: 'OP-M2', by: 'tester' });
assert.ok(m2.warn_min_diesel, 'بحد أدنى ٢٥٪ التحذير بيظهر على المرجع كمان');
assert.strictEqual(r2(m2.warn_min_diesel.min_amount), r2(P * 0.25), 'الحد الأدنى من الإعداد = ١٥٣٧٥');
D.setSetting('min_diziel_pct', 0.08); D.bump();
console.log('UJ-DIESEL-MIN-PCT PASS ' + JSON.stringify({ ref: { truck: r2(ref.cost_budget), agent: r2(ref.agent), diesel: r2(ref.dizel_take), admin: r2(ref.admin), warn: ref.warn_min_diesel }, high_truck: { truck: r2(hi.cost_budget), diesel: r2(hi.dizel_take), min: r2(hi.warn_min_diesel.min_amount), shortfall: r2(hi.warn_min_diesel.shortfall), by: hi.warn_min_diesel.by, proceeds: r2(hi.cost_budget + hi.agent + hi.dizel_take) }, insured: { reserved: r2(wi.insurance_reserved), diesel: r2(wi.dizel_take) } }));
H.done();
