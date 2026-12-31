// OWNER-NET-20 — قرار محمد ٣١ ديسمبر ٢٠٢٦ (318119615 · 318126418 «المالك هوا المورد وحد المسميات»):
//   سعر العربية المسجّل = إجمالي، والمالك بياخد السعر − ٢٠٪ (٧٪ عمولة ديزل + ١٣٪ تأمين pass-through).
//   على ١٠٠٬٠٠٠ ⇒ مالك ٨٠٬٠٠٠ · ديزل ٧٬٠٠٠ · تأمين ١٣٬٠٠٠.
//   + تجاوز النسب لكل نقلة (op_split) بيكسب على الإعدادات، ومجموع النسب لازم يفضل تحت ١٠٠٪.
const H = require('./_evharness').boot('owner-net-20');
const D = H.D, PL = require('../pricelayer'), RD = require('../ratedefaults');
const assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
const PRICE = 115000, SUP = 100000;   // سعر عميل ١١٥٬٠٠٠ · عربية ١٠٠٬٠٠٠ · إداري ٣٪ = ٣٤٥٠

const d = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-OWN' });
assert.ok(d.ok, 'القسمة رجعت');
assert.strictEqual(r2(d.owner_net), 80000, 'المالك = ١٠٠٬٠٠٠ − ٢٠٪ = ٨٠٬٠٠٠ — الفعلي ' + d.owner_net);
assert.strictEqual(r2(d.cost_budget), 80000, 'نصيب المالك في القسمة ٨٠٬٠٠٠ — الفعلي ' + d.cost_budget);
assert.strictEqual(r2(d.insurance_reserved), 13000, 'التأمين ١٣٪ × ١٠٠٬٠٠٠ = ١٣٬٠٠٠ — الفعلي ' + d.insurance_reserved);
assert.strictEqual(r2(d.agent), 2000, 'الوكيل ٢٪ × ١٠٠٬٠٠٠ = ٢٬٠٠٠ — الفعلي ' + d.agent);
assert.strictEqual(r2(d.dizel_take), 23450, 'ديزل = (١١٥٬٠٠٠+٣٬٤٥٠) − ٨٠٬٠٠٠ − ١٣٬٠٠٠ − ٢٬٠٠٠ = ٢٣٬٤٥٠ — الفعلي ' + d.dizel_take);
assert.strictEqual(r2(d.owner_net + d.insurance_reserved), 93000, 'المالك + التأمين = ٩٣٬٠٠٠ (٧٪ الباقية جزء من نصيب ديزل)');
assert.strictEqual(r2(d.admin), 3450, 'الإداري ٣٪ فوق = ٣٬٤٥٠');

// تجاوز لنقلة واحدة: تأمين ١٠٪ بدل ١٣٪ ⇒ المالك بياخد ٨٣٪
const ov = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-OVR', insurancePct: 0.10 });
assert.strictEqual(r2(ov.owner_net), 83000, 'بتجاوز ١٠٪: المالك ٨٣٬٠٠٠ — الفعلي ' + ov.owner_net);
assert.strictEqual(r2(ov.insurance_reserved), 10000, 'وبتجاوز ١٠٪: التأمين ١٠٬٠٠٠ — الفعلي ' + ov.insurance_reserved);
// والنقلة التانية (من غير تجاوز) مااتأثرتش
const d2 = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-OWN2' });
assert.strictEqual(r2(d2.owner_net), 80000, 'نقلة تانية من غير تجاوز: المالك ٨٠٬٠٠٠ — الفعلي ' + d2.owner_net);
assert.strictEqual(r2(d2.insurance_reserved), 13000, 'ونفس التأمين الافتراضي ١٣٬٠٠٠');

// مجموع النسب ≥ ١٠٠٪ مرفوض
const bad = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-BAD', insurancePct: 0.95 });
assert.strictEqual(bad.ok, false, '٩٥٪ تأمين + ٧٪ عمولة ⇒ مرفوض');
assert.strictEqual(bad.code, 'OWNER_CUT_OVER_100', 'كود الرفض OWNER_CUT_OVER_100 — الفعلي ' + bad.code);

// الافتراضيات من الإعدادات
assert.strictEqual(+RD.DEFAULT_INSURANCE_RESERVE_PCT, 0.13, 'افتراضي التأمين ١٣٪');
assert.strictEqual(+RD.DEFAULT_COMM_PCT, 0.07, 'افتراضي العمولة ٧٪');

console.log('OWNER-NET-20 PASS ' + JSON.stringify({ owner: r2(d.owner_net), ins: r2(d.insurance_reserved), diesel: r2(d.dizel_take), override_owner: r2(ov.owner_net), rejected: bad.code }));
H.done();
