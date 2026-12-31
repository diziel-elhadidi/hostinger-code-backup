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
const PRICE = 61500, SUPPLIER = 49500;
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

// ١) النقلة المرجعية بالحرف
const sp = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-REF' });
assert.strictEqual(r2(sp.cost_budget), 49500, 'المالك بياخد سعره كامل ٤٩٥٠٠ — الفعلي ' + sp.cost_budget);
assert.strictEqual(r2(sp.insurance_reserved), 8043.75, 'التأمين ١٣٪ × B ٦١٨٧٥ = ٨٠٤٣٫٧٥ — الفعلي ' + sp.insurance_reserved);
assert.strictEqual(r2(sp.agent), 1237.5, 'الوكيل ٢٪ × B ٦١٨٧٥ = ١٢٣٧٫٥٠ — الفعلي ' + sp.agent);
assert.strictEqual(r2(sp.admin), 1856.25, 'الإداري ٣٪ × B ٦١٨٧٥ = ١٨٥٦٫٢٥ — الفعلي ' + sp.admin);
assert.strictEqual(r2(sp.dizel_take), 4575, 'ديزل = ٦١٥٠٠ − ٤٩٥٠٠ − ٨٠٤٣٫٧٥ − ١٢٣٧٫٥ = ٤٥٧٥ — الفعلي ' + sp.dizel_take);
const dist = r2(sp.cost_budget + sp.insurance_reserved + sp.agent + sp.dizel_take);
assert.strictEqual(dist, r2(PRICE + sp.admin), 'هوية المجموع: مالك+تأمين+وكيل+ديزل = العميل + الإداري — الفعلي ' + dist);
assert.strictEqual(dist, 63356.25, 'وقبل الضريبة = ٦٣٣٥٦٫٢٥ — الفعلي ' + dist);
const vat = r2(dist * 0.14), total = r2(dist + vat);
assert.strictEqual(vat, 8869.88, 'ضريبة ١٤٪ = ٨٨٦٩٫٨٨ — الفعلي ' + vat);
assert.strictEqual(total, 72226.13, 'العميل يدفع ٧٢٢٢٦٫١٣ — الفعلي ' + total);

// ٢) نفس الموديل على سعر تاني — الهوية تفضل ماسكة
const sp2 = PL.splitPrice(10000, 'single', 6000, 0, null, { operation: 'OP-T2' });
assert.strictEqual(r2(sp2.cost_budget), 6000, 'المالك بياخد سعره كامل ٦٠٠٠ — الفعلي ' + sp2.cost_budget);
assert.strictEqual(r2(sp2.insurance_reserved), 975, 'تأمين ١٣٪ × B ٧٥٠٠ = ٩٧٥ — الفعلي ' + sp2.insurance_reserved);
assert.strictEqual(r2(sp2.agent), 150, 'وكيل ٢٪ × B ٧٥٠٠ = ١٥٠ — الفعلي ' + sp2.agent);
assert.strictEqual(r2(sp2.admin), 225, 'إداري ٣٪ × B ٧٥٠٠ = ٢٢٥ — الفعلي ' + sp2.admin);
assert.strictEqual(r2(sp2.dizel_take), 3100, 'ديزل = ١٠٠٠٠ − ٦٠٠٠ − ٩٧٥ − ١٥٠ = ٢٨٧٥ + إداري ٢٢٥ = ٣١٠٠ — الفعلي ' + sp2.dizel_take);
assert.strictEqual(r2(sp2.cost_budget + sp2.insurance_reserved + sp2.agent + sp2.dizel_take), 10225, 'الهوية على ١٠٠٠٠/٦٠٠٠: ١٠٢٢٥ — الفعلي ' + r2(sp2.cost_budget + sp2.insurance_reserved + sp2.agent + sp2.dizel_take));

// ٣) قسط تأمين مكتوب على النقلة بيكسب على النسبة، والهوية لسه ماسكة
const sp3 = PL.splitPrice(PRICE, 'single', SUPPLIER, 1500, null, { operation: 'OP-INS' });
assert.strictEqual(r2(sp3.insurance_reserved), 1500, 'القسط المكتوب هو المحجوز — الفعلي ' + sp3.insurance_reserved);
assert.strictEqual(r2(sp3.cost_budget), 49500, 'القسط مابيلمسش نصيب المالك');
assert.strictEqual(r2(sp3.cost_budget + sp3.insurance_reserved + sp3.agent + sp3.dizel_take), 63356.25, 'الهوية ماسكة مع القسط المكتوب — الفعلي ' + r2(sp3.cost_budget + sp3.insurance_reserved + sp3.agent + sp3.dizel_take));

// ٤) النسب من الإعدادات (مش محفورة في الكود)
D.setSetting('truck_pct', 0.75); D.bump();
const sp4 = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-SET' });
assert.strictEqual(r2(sp4.cost_budget), 49500, 'بعد الإعداد ٧٥٪: المالك لسه بياخد ٤٩٥٠٠ كامل — الفعلي ' + sp4.cost_budget);
assert.strictEqual(r2(sp4.cost_budget + sp4.insurance_reserved + sp4.agent + sp4.dizel_take), 63480, 'والهوية لسه ماسكة (B ٦٦٠٠٠) — الفعلي ' + r2(sp4.cost_budget + sp4.insurance_reserved + sp4.agent + sp4.dizel_take));
D.setSetting('truck_pct', 0.80); D.bump();

console.log('UJ-SPLIT-80-2-18 PASS ' + JSON.stringify({ ref: { owner: r2(sp.cost_budget), ins: r2(sp.insurance_reserved), agent: r2(sp.agent), admin: r2(sp.admin), diesel: r2(sp.dizel_take), pre_vat: dist, vat, total } }));
H.done();
