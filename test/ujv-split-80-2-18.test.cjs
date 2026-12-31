// UJ-SPLIT-B-OWNER-80 — نموذج الأساس B (قرار محمد ٣١ ديسمبر ٢٠٢٦، أرقامه هو):
//   مالك ٨٠٬٠٠٠ ⇒ B = ٨٠٬٠٠٠ ÷ ٠٫٨٠ = ١٠٠٬٠٠٠ · عميل ١٠٣٬٠٠٠ · تأمين ١٣٬٠٠٠ · وكيل ٢٬٠٠٠ · ديزل ٨٬٠٠٠.
//   **المالك بياخد سعره كامل — مفيش خصم ٢٠٪ منه** (الموديل القديم owner-net-80 اتلغى).
//   التأمين والوكيل وديزل نسب من B = سعر المالك ÷ نسبة المالك.
//   الهوية اللي أي فرق جنيه فيها يفشل التيست: (مالك + تأمين + وكيل + ديزل) = سعر العميل قبل الضريبة.
// النقلة المرجعية هنا (مورد ٤٩٥٠٠ · عميل ٦١٥٠٠): B = ٦١٨٧٥ · مالك ٤٩٥٠٠ · تأمين ٨٠٤٣٫٧٥ · وكيل ١٢٣٧٫٥٠ ·
//   إداري ١٨٥٦٫٢٥ · ديزل ٤٥٧٥ · قبل الضريبة ٦٣٣٥٦٫٢٥ · ضريبة ٨٨٦٩٫٨٨ · العميل يدفع ٧٢٢٢٦٫١٣.
const H = require('./_evharness').boot('ujv-split-80-2-18');
const D = H.D, PL = require('../pricelayer'), TS = require('../tripsplit');
const assert = require('assert');
// ٣١ ديسمبر (قرار main، مثال محمد المقفول): العميل = ١٫٠١ × B. على B ٦١٨٧٥ ⇒ العميل ٦٢٤٩٣٫٧٥.
// ٦١٥٠٠ سعر مش مطابق النموذج (بيطلع عليه تحذير PRICE_BELOW_MODEL).
const PRICE = 62493.75, SUPPLIER = 49500;
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

// ١) النقلة المرجعية بالحرف
const sp = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-REF' });
assert.strictEqual(r2(sp.cost_budget), 49500, 'المالك بياخد سعره كامل ٤٩٥٠٠ — الفعلي ' + sp.cost_budget);
assert.strictEqual(r2(sp.insurance_reserved), 8043.75, 'التأمين ١٣٪ × B ٦١٨٧٥ = ٨٠٤٣٫٧٥ — الفعلي ' + sp.insurance_reserved);
// ٣١ ديسمبر (قرار main نقلًا عن محمد بالحرف): «النسبة على قيمة حساب العربية بس، الخصم من ديزل» —
// يعني عمولة الوكيل ٢٪ من ٤٩٥٠٠ = ٩٩٠، مش ٢٪ من B.
assert.strictEqual(r2(sp.agent), 990, 'الوكيل ٢٪ × حساب العربية ٤٩٥٠٠ = ٩٩٠ — الفعلي ' + sp.agent);
assert.strictEqual(r2(sp.admin), 1856.25, 'الإداري ٣٪ × B ٦١٨٧٥ = ١٨٥٦٫٢٥ — الفعلي ' + sp.admin);
// القرار: ديزل = ٨٪ × B دايمًا = ٤٩٥٠ (مش ٤٥٧٥ اللي كانت على أساس عمولة الوكيل القديمة).
assert.strictEqual(r2(sp.dizel_take), 4950, 'ديزل ٨٪ × B ٦١٨٧٥ = ٤٩٥٠ — الفعلي ' + sp.dizel_take);
// الهوية (قرار main ٣١ ديسمبر ٢٠٢٦، نقلًا عن مثال محمد): مالك + تأمين + ديزل = العميل،
// وديزل = إداري + وكيل + صافي ديزل. الإداري بيتدفع من الـ٨٪ بتاعة ديزل مش فوق سعر العميل.
const parts = r2(sp.cost_budget + sp.insurance_reserved + sp.dizel_take);
assert.strictEqual(parts, r2(PRICE), 'مالك + تأمين + ديزل = العميل ٦٢٤٩٣٫٧٥ — الفعلي ' + parts);
const netDizel = r2(sp.dizel_take - sp.admin - sp.agent);
assert.ok(netDizel > 0, 'ديزل = إداري + وكيل + صافي ديزل — صافي ديزل ' + netDizel);
assert.strictEqual(r2(sp.admin + sp.agent + netDizel), r2(sp.dizel_take), 'والجمع بيرجّع ديزل كامل');
const vat = r2(PRICE * 0.14), total = r2(PRICE + vat);
assert.strictEqual(vat, 8749.13, 'ضريبة ١٤٪ على سعر العميل = ٨٧٤٩٫١٣ — الفعلي ' + vat);
assert.strictEqual(total, 71242.88, 'العميل يدفع ٧١٢٤٢٫٨٨ — الفعلي ' + total);

// ٢) نفس الموديل على سعر تاني — العميل = ١٫٠١ × B: مالك ٦٠٠٠ ⇒ B ٧٥٠٠ ⇒ العميل ٧٥٧٥
const sp2 = PL.splitPrice(7575, 'single', 6000, 0, null, { operation: 'OP-T2' });
assert.strictEqual(r2(sp2.cost_budget), 6000, 'المالك بياخد سعره كامل ٦٠٠٠ — الفعلي ' + sp2.cost_budget);
assert.strictEqual(r2(sp2.insurance_reserved), 975, 'تأمين ١٣٪ × B ٧٥٠٠ = ٩٧٥ — الفعلي ' + sp2.insurance_reserved);
// عمولة الوكيل ٢٪ من حساب العربية (٦٠٠٠) مش من B — قرار main ٣١ ديسمبر.
assert.strictEqual(r2(sp2.agent), 120, 'وكيل ٢٪ × ٦٠٠٠ = ١٢٠ — الفعلي ' + sp2.agent);
assert.strictEqual(r2(sp2.admin), 225, 'إداري ٣٪ × B ٧٥٠٠ = ٢٢٥ — الفعلي ' + sp2.admin);
assert.strictEqual(r2(sp2.dizel_take), 600, 'ديزل ٨٪ × B ٧٥٠٠ = ٦٠٠ — الفعلي ' + sp2.dizel_take);
assert.strictEqual(r2(sp2.cost_budget + sp2.insurance_reserved + sp2.dizel_take), 7575, 'الهوية على ٧٥٧٥/٦٠٠٠: مالك+تأمين+ديزل = العميل — الفعلي ' + r2(sp2.cost_budget + sp2.insurance_reserved + sp2.dizel_take));

// ٣) قسط تأمين مكتوب: ديزل ٨٪ × B ثابتة، والعميل هو اللي بيتعاد حسابه
//    = مالك + التأمين (نصًّا كان أو مكتوب) + ديزل. (قرار main ٣١ ديسمبر ٢٠٢٦)
const sp3 = PL.splitPrice(62493.75, 'single', 49500, 1500, null, { operation: 'OP-INS' });
assert.strictEqual(r2(sp3.insurance_reserved), 1500, 'القسط المكتوب هو المحجوز — الفعلي ' + sp3.insurance_reserved);
assert.strictEqual(r2(sp3.cost_budget), 49500, 'القسط مابيلمسش نصيب المالك');
assert.strictEqual(r2(sp3.dizel_take), 4950, 'ديزل ٨٪ × B ٦١٨٧٥ = ٤٩٥٠ ثابتة — الفعلي ' + sp3.dizel_take);
// العميل المفروض = ٤٩٥٠٠ + ١٥٠٠ + ٤٩٥٠ = ٥٥٩٥٠
assert.strictEqual(r2(sp3.base), 55950, 'سعر العميل المحسوب مع القسط المكتوب = ٥٥٩٥٠ — الفعلي ' + r2(sp3.base));

// ٤) truck_pct = ٧٥٪ ⇒ B ٦٦٠٠٠ والتأمين والديزل والعميل كلهم يتبعوا B الجديد (مفيش رقم يتثبت)
D.setSetting('truck_pct', 0.75); D.bump();
const sp4 = PL.splitPrice(62493.75, 'single', 49500, 0, null, { operation: 'OP-SET' });
assert.strictEqual(r2(sp4.cost_budget), 49500, 'بعد الإعداد ٧٥٪: المالك لسه بياخد ٤٩٥٠٠ كامل — الفعلي ' + sp4.cost_budget);
assert.strictEqual(r2(sp4.insurance_reserved), 8580, 'تأمين ١٣٪ × B ٦٦٠٠٠ = ٨٥٨٠ — الفعلي ' + sp4.insurance_reserved);
assert.strictEqual(r2(sp4.dizel_take), 5280, 'ديزل ٨٪ × B ٦٦٠٠٠ = ٥٢٨٠ — الفعلي ' + sp4.dizel_take);
assert.strictEqual(r2(sp4.base), 63360, 'سعر العميل المحسوب على B ٦٦٠٠٠ = ٤٩٥٠٠+٨٥٨٠+٥٢٨٠ = ٦٣٣٦٠ — الفعلي ' + r2(sp4.base));
D.setSetting('truck_pct', 0.80); D.bump();

// ٥) سعر عميل أقل من النموذج (٦١٥٠٠ < ٦٢٤٩٣٫٧٥) لازم يطلع عليه تحذير PRICE_BELOW_MODEL
//    ⚠️ فجوة مفتوحة: التحذير مش موجود في الكود (بند PRICE_BELOW_MODEL-MISSING).
const sp5 = PL.splitPrice(61500, 'single', 49500, 0, null, { operation: 'OP-LOW' });
assert.ok(/PRICE_BELOW_MODEL/.test(String(sp5.warn || sp5.warn_below_supplier || '')), 'تحذير PRICE_BELOW_MODEL على سعر أقل من النموذج — الفعلي warn=' + sp5.warn);

console.log('UJ-SPLIT-80-2-18 PASS ' + JSON.stringify({ ref: { owner: r2(sp.cost_budget), ins: r2(sp.insurance_reserved), agent: r2(sp.agent), admin: r2(sp.admin), diesel: r2(sp.dizel_take), pre_vat: dist, vat, total } }));
H.done();
