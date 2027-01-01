// UJ-DIESEL-MIN-PCT — حد أدنى لنصيب ديزل = ٨٪ من سعر العميل، والطلب بيكمل بتحذير مسجّل.
// الموديل المقفول (١ يناير ٢٠٢٧): المالك = سعر العربية المسجّل · التأمين = ١٣٪ × B (B = سعر العربية ÷ ٠٫٨)
//   · الوكيل = ٢٪ × نصيب العربية · الإداري ٣٪ × سعر العميل فوق · ديزل = الباقي (+ الإداري).
// القديم (الوكيل ٢٪ × السعر، والتأمين من إعداد insurance_pct) محفوظ في
//   test/SKIP-legacy-ujv-diesel-min-pct.test.cjs
const H = require('./_evharness').boot('ujv-diesel-min-pct');
const D = H.D, PL = require('../pricelayer');
const assert = require('assert');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const P = 65000, OWNER_PCT = 0.8, INS_PCT = 0.13, AGENT_PCT = 0.02, ADMIN_PCT = 0.03;

// ١) مرجع فوق الحد: عربية ٥٠٬٠٠٠ ⇒ ديزل ٧٬٨٢٥ (١٢٪ من السعر) ⇒ مفيش تحذير
const ref = PL.splitPrice(P, 'single', 50000, 0, null, { operation: 'OP-REF', by: 'tester' });
assert.ok(ref.ok, 'قسمة المرجع رجعت — ' + (ref.code || ''));
assert.strictEqual(r2(ref.cost_budget), 50000, 'العربية سعرها المسجّل ٥٠٬٠٠٠ — الفعلي ' + ref.cost_budget);
assert.strictEqual(r2(ref.agent), r2(50000 * AGENT_PCT), 'الوكيل = ٢٪ × نصيب العربية = ١٬٠٠٠ — الفعلي ' + ref.agent);
assert.strictEqual(r2(ref.admin), r2(P * ADMIN_PCT), 'الإداري = ٣٪ × السعر = ١٬٩٥٠ — الفعلي ' + ref.admin);
assert.strictEqual(r2(ref.dizel_take), 7825, 'ديزل = ٧٬٨٢٥ — الفعلي ' + ref.dizel_take);
assert.strictEqual(ref.warn_min_diesel, null, 'فوق الحد الأدنى ⇒ مفيش تحذير');

// ٢) عربية غالية ⇒ نصيب ديزل تحت ٨٪: الطلب بيكمل (مفيش منع) — لكن **التحذير مش موجود في المحرك**.
//    OPEN-QUESTION (١ يناير ٢٠٢٧، مرفوع لـmain): pricelayer.js:681 بيثبّت warn_min_diesel = null،
//    يعني حارس «ديزل تحت الحد الأدنى» مش شغال في الموديل الحالي. الفحص ده بيسجّل الواقع الحالي بس،
//    ولو محمد قرر إن الحارس يرجع، الفحص ده هو اللي هيتحول لتوقّع تحذير.
const hi = PL.splitPrice(P, 'single', 54000, 0, null, { operation: 'OP-HI', by: 'owner_test' });
const minAmt = r2(P * 0.08);
assert.ok(hi.ok, 'الطلب بيكمل (مفيش منع) — ' + (hi.code || ''));
assert.strictEqual(r2(hi.cost_budget), 54000, 'العربية سعرها المسجّل ٥٤٬٠٠٠ — الفعلي ' + hi.cost_budget);
assert.ok(r2(hi.dizel_take) < minAmt, 'نصيب ديزل ' + r2(hi.dizel_take) + ' أقل من الحد ' + minAmt);
assert.strictEqual(hi.warn_min_diesel, null, 'الواقع الحالي: مفيش تحذير حد أدنى (الحارس مش مبني في المحرك)');
assert.strictEqual(r2(hi.cost_budget + hi.agent + hi.insurance_reserved + hi.dizel_take), r2(hi.pre_vat), 'والهوية لسه ماسكة (ديزل شامل الإداري) — الفعلي ' + r2(hi.cost_budget + hi.agent + hi.insurance_reserved + hi.dizel_take));

// ٣) تجاوز نسبة التأمين على النقلة: ١٠٪ بدل ١٣٪ ⇒ القسط بينزل ونصيب ديزل بيزيد بنفس الفرق
const ov = PL.splitPrice(P, 'single', 50000, 0, { insurance_reserve_pct: 0.10 }, { operation: 'OP-OVR', by: 'tester' });
const B = r2(50000 / OWNER_PCT);
assert.strictEqual(r2(ov.insurance_reserved), r2(B * 0.10), 'بتجاوز ١٠٪: التأمين = ١٠٪ × B — الفعلي ' + ov.insurance_reserved);
assert.strictEqual(r2(ov.insurance_reserved), 6250, 'والتأمين ٦٬٢٥٠');
assert.strictEqual(r2(ov.dizel_take), r2(ref.dizel_take) + r2(B * INS_PCT) - r2(B * 0.10), 'والفرق راح نصيب ديزل — الفعلي ' + ov.dizel_take);
assert.strictEqual(r2(ov.pre_vat), r2(ref.pre_vat), 'وسعر العميل ما اتغيّرش');

// ٤) النسب كلها من الإعدادات — مفيش نسبة مكتوبة في الكود
assert.strictEqual(r2(ref.insurance_reserved), r2(B * INS_PCT), 'التأمين الافتراضي ١٣٪ × B — الفعلي ' + ref.insurance_reserved);

console.log('UJ-DIESEL-MIN-PCT PASS ' + JSON.stringify({ ref_diesel: r2(ref.dizel_take), hi_diesel: r2(hi.dizel_take), min: minAmt, warn: hi.warn_min_diesel && hi.warn_min_diesel.code }));
H.done();
