// UJ-DIESEL-MIN-PCT — على نموذج ٣١ ديسمبر ٢٠٢٦ (المنشور على برود 1476f38209):
//   سعر العربية المسجّل = إجمالي · المالك بياخد السعر − ٢٠٪ (٧٪ عمولة ديزل + ١٣٪ تأمين pass-through).
//   التأمين والعمولة بيتحسبوا على **سعر العربية** · الإداري ٣٪ فوق سعر العميل · الوكيل ٢٪ من سعر العربية ·
//   ديزل = الباقي. **حد أدنى لنصيب ديزل = ٨٪ من سعر العميل** — لو أقل: الطلب يكمل، تحذير + تسجيل مين كمّل. مفيش منع.
const H = require('./_evharness').boot('ujv-diesel-min-31dec');
const PL = require('../pricelayer');
const assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
const P = 61500;

// ١) المرجع: عربية ٤٩٬٥٠٠ ⇒ مالك ٣٩٬٦٠٠ · تأمين ٦٬٤٣٥ · وكيل ٩٩٠ · إداري ١٬٨٤٥ · ديزل ١٦٬٣٢٠
const ref = PL.splitPrice(P, 'single', 49500, 0, null, { operation: 'OP-REF', by: 'tester' });
assert.strictEqual(r2(ref.owner_net), 39600, 'المالك = ٤٩٬٥٠٠ − ٢٠٪ = ٣٩٬٦٠٠ — الفعلي ' + ref.owner_net);
assert.strictEqual(r2(ref.insurance_reserved), 6435, 'التأمين ١٣٪ × ٤٩٬٥٠٠ = ٦٬٤٣٥ — الفعلي ' + ref.insurance_reserved);
assert.strictEqual(r2(ref.agent), 990, 'الوكيل ٢٪ × ٤٩٬٥٠٠ = ٩٩٠ — الفعلي ' + ref.agent);
assert.strictEqual(r2(ref.admin), 1845, 'الإداري ٣٪ فوق = ١٬٨٤٥ — الفعلي ' + ref.admin);
assert.strictEqual(r2(ref.dizel_take), 16320, 'ديزل = ٦٣٬٣٤٥ − ٣٩٬٦٠٠ − ٦٬٤٣٥ − ٩٩٠ = ١٦٬٣٢٠ — الفعلي ' + ref.dizel_take);
assert.strictEqual(r2(ref.owner_net + ref.insurance_reserved + ref.agent + ref.dizel_take), r2(ref.invoice), 'القسمة بتقفل على اللي العميل بيدفعه');
assert.strictEqual(ref.warn_min_diesel, null, 'المرجع: مفيش تحذير حد أدنى (١٦٬٣٢٠ > ٤٬٩٢٠)');

// ٢) عربية غالية: ٦٢٬٠٠٠ ⇒ ديزل ٤٬٤٤٥ + إداري ١٬٨٤٥ = ٦٬٢٩٠ ⇒ فوق الحد ⇒ مفيش تحذير
const hi = PL.splitPrice(P, 'single', 62000, 0, null, { operation: 'OP-HI', by: 'owner_test' });
assert.strictEqual(r2(hi.owner_net), 49600, 'عربية ٦٢٬٠٠٠ ⇒ مالك ٤٩٬٦٠٠');
assert.strictEqual(r2(hi.dizel_take), 4445, 'ديزل ٤٬٤٤٥ — الفعلي ' + hi.dizel_take);
assert.strictEqual(hi.warn_min_diesel, null, '٤٬٤٤٥ + ١٬٨٤٥ = ٦٬٢٩٠ ≥ ٤٬٩٢٠ ⇒ مفيش تحذير');

// ٣) عربية ٦٤٬٠٠٠ ⇒ نصيب ديزل الكلي ٤٬٣٩٠ أقل من ٨٪ (٤٬٩٢٠) ⇒ تحذير + الطلب بيكمل
const minAmt = r2(P * 0.08);
const low = PL.splitPrice(P, 'single', 64000, 0, null, { operation: 'OP-LOW', by: 'owner_test' });
assert.strictEqual(low.ok, true, 'الطلب بيكمل — مفيش منع');
assert.strictEqual(r2(low.dizel_take), 2545, 'ديزل ٢٬٥٤٥ — الفعلي ' + low.dizel_take);
assert.ok(low.warn_min_diesel, 'فيه تحذير DIESEL_BELOW_MIN');
assert.strictEqual(low.warn_min_diesel.code, 'DIESEL_BELOW_MIN', 'الكود');
assert.strictEqual(r2(low.warn_min_diesel.min_amount), minAmt, 'الحد الأدنى ٤٬٩٢٠ — الفعلي ' + low.warn_min_diesel.min_amount);
assert.strictEqual(r2(low.warn_min_diesel.dizel_take), 4390, 'التحذير بيقيس الباقي + الإداري = ٤٬٣٩٠ — الفعلي ' + low.warn_min_diesel.dizel_take);
assert.strictEqual(r2(low.warn_min_diesel.dizel_remainder), 2545, 'والباقي لوحده ٢٬٥٤٥ مسجّل في التحذير');
assert.strictEqual(r2(low.warn_min_diesel.shortfall), 530, 'النقص ٥٣٠ — الفعلي ' + low.warn_min_diesel.shortfall);
assert.strictEqual(low.warn_min_diesel.by, 'owner_test', 'مين كمّل مسجّل في التحذير');

console.log('DIESEL-MIN-31DEC PASS ' + JSON.stringify({ owner: r2(ref.owner_net), diesel: r2(ref.dizel_take), warn_at: r2(low.warn_min_diesel && low.warn_min_diesel.dizel_take) }));
H.done();
