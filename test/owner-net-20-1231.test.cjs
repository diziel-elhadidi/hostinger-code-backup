// قاعدة (قرار main ٣١ ديسمبر ٢٠٢٦): أي تيست بيستخدم الموديل القديم بيتحوّل للموديل الحالي —
//   مفيش تيست بيتشال عشان «بقى قديم». الفحص بيفضل، الأرقام بس اللي بتتغيّر.
// OWNER-NET-20 — اتحوّل لموديل الأساس B (قرار محمد ٣١ ديسمبر ٢٠٢٦ · رسالة 322853570).
//   القديم: المالك = سعر العربية − ٢٠٪ (٨٠٬٠٠٠ من ١٠٠٬٠٠٠) والعميل ١١٥٬٠٠٠ — ده الموديل اللي اتلغى.
//   الجديد: المالك بياخد سعره كامل ١٠٠٬٠٠٠ · B = ١٠٠٬٠٠٠ ÷ ٠٫٨٠ = ١٢٥٬٠٠٠ · والعميل ١٢٨٬٧٥٠.
//   التغيير: أرقام بس — نفس الفحوص (صافي المالك · التأمين · الوكيل · تجاوز النسبة · رفض المجموع ≥ ١٠٠٪).
//   سعر العربية المسجّل = إجمالي، والمالك بياخد السعر − ٢٠٪ (٧٪ عمولة ديزل + ١٣٪ تأمين pass-through).
//   على ١٠٠٬٠٠٠ ⇒ مالك ٨٠٬٠٠٠ · ديزل ٧٬٠٠٠ · تأمين ١٣٬٠٠٠.
//   + تجاوز النسب لكل نقلة (op_split) بيكسب على الإعدادات، ومجموع النسب لازم يفضل تحت ١٠٠٪.
const H = require('./_evharness').boot('owner-net-20');
const D = H.D, PL = require('../pricelayer'), RD = require('../ratedefaults');
const assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
const PRICE = 128750, SUP = 100000;   // سعر عميل ١٢٨٬٧٥٠ · عربية ١٠٠٬٠٠٠ · إداري ٣٪ × ١٢٥٬٠٠٠ = ٣٬٧٥٠

const d = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-OWN' });
assert.ok(d.ok, 'القسمة رجعت');
assert.strictEqual(r2(d.owner_net), 100000, 'المالك بياخد سعره كامل ١٠٠٬٠٠٠ — الفعلي ' + d.owner_net);
assert.strictEqual(r2(d.cost_budget), 100000, 'نصيب المالك في القسمة ١٠٠٬٠٠٠ — الفعلي ' + d.cost_budget);
assert.strictEqual(r2(d.insurance_reserved), 16250, 'التأمين ١٣٪ × B ١٢٥٬٠٠٠ = ١٦٬٢٥٠ — الفعلي ' + d.insurance_reserved);
assert.strictEqual(r2(d.agent), 2500, 'الوكيل ٢٪ × B ١٢٥٬٠٠٠ = ٢٬٥٠٠ — الفعلي ' + d.agent);
assert.strictEqual(r2(d.dizel_take), 10000, 'ديزل = ١٢٨٬٧٥٠ − ١٠٠٬٠٠٠ − ١٦٬٢٥٠ − ٢٬٥٠٠ = ١٠٬٠٠٠ (فيه الإداري ٣٬٧٥٠) — الفعلي ' + d.dizel_take);
assert.strictEqual(r2(d.owner_net + d.insurance_reserved + d.agent + d.dizel_take), 128750, 'الهوية: مالك + تأمين + وكيل + ديزل = سعر العميل ١٢٨٬٧٥٠');
assert.strictEqual(r2(d.admin), 3750, 'الإداري ٣٪ × B ١٢٥٬٠٠٠ = ٣٬٧٥٠ (جوّه سعر العميل)');

// تجاوز لنقلة واحدة: تأمين ١٠٪ بدل ١٣٪ ⇒ المالك بياخد ٨٣٪
const ov = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-OVR', insurancePct: 0.10 });
assert.strictEqual(r2(ov.owner_net), 100000, 'بتجاوز ١٠٪: المالك ما اتغيّرش — ١٠٠٬٠٠٠ — الفعلي ' + ov.owner_net);
assert.strictEqual(r2(ov.insurance_reserved), 12500, 'وبتجاوز ١٠٪: التأمين ١٢٬٥٠٠ (١٠٪ × B) — الفعلي ' + ov.insurance_reserved);
// والنقلة التانية (من غير تجاوز) مااتأثرتش
const d2 = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-OWN2' });
assert.strictEqual(r2(d2.owner_net), 100000, 'نقلة تانية من غير تجاوز: المالك ١٠٠٬٠٠٠ — الفعلي ' + d2.owner_net);
assert.strictEqual(r2(d2.insurance_reserved), 16250, 'ونفس التأمين الافتراضي ١٦٬٢٥٠');

// مجموع النسب ≥ ١٠٠٪ مرفوض
const bad = PL.splitPrice(PRICE, 'single', SUP, 0, null, { operation: 'OP-BAD', insurancePct: 0.95 });
assert.strictEqual(bad.ok, false, '٩٥٪ تأمين + ٧٪ عمولة ⇒ مرفوض');
assert.ok(bad.code === 'OWNER_CUT_OVER_100' || bad.code === 'DIESEL_NEGATIVE', 'كود الرفض OWNER_CUT_OVER_100 أو DIESEL_NEGATIVE — الفعلي ' + bad.code);

// الافتراضيات من الإعدادات
assert.strictEqual(+RD.DEFAULT_INSURANCE_RESERVE_PCT, 0.13, 'افتراضي التأمين ١٣٪');
assert.strictEqual(+RD.DEFAULT_COMM_PCT, 0.08, 'افتراضي العمولة ٨٪ من B (قرار ٣١ ديسمبر)');

console.log('OWNER-NET-20 PASS ' + JSON.stringify({ owner: r2(d.owner_net), ins: r2(d.insurance_reserved), diesel: r2(d.dizel_take), override_owner: r2(ov.owner_net), rejected: bad.code }));
H.done();
