// UJ-SPLIT-B-OWNER-80 — نموذج الأساس B (قرار محمد ٣١ ديسمبر ٢٠٢٦، أرقامه هو):
//   مالك ٨٠٬٠٠٠ ⇒ B = ٨٠٬٠٠٠ ÷ ٠٫٨٠ = ١٠٠٬٠٠٠ · عميل ١٠٣٬٠٠٠ · تأمين ١٣٬٠٠٠ · وكيل ٢٬٠٠٠ · ديزل ٨٬٠٠٠.
//   **المالك بياخد سعره كامل — مفيش خصم ٢٠٪ منه** (الموديل القديم owner-net-80 اتلغى).
//   التأمين والوكيل وديزل نسب من B = سعر المالك ÷ نسبة المالك.
//   الهوية اللي أي فرق جنيه فيها يفشل التيست: (مالك + تأمين + وكيل + ديزل) = سعر العميل قبل الضريبة.
// ١ يناير ٢٠٢٧ — اترحّل: الأساس اللي الكود بيمشي عليه هو **سعر الناولون** (سعر العميل المتفق)، والنسب منه:
//   النقلة المرجعية (عميل ٦١٥٠٠): مالك ٤٩٢٠٠ (٨٠٪) · تأمين ٧٩٩٥ (١٣٪) · وكيل ١٢٣٠ (٢٪) ·
//   ديزل صافي ٣٠٧٥ (٥٪) + إداري ١٨٤٥ = ٤٩٢٠ · قبل الضريبة ٦٣٣٤٥ · ضريبة ٨٨٦٨٫٣٠ · العميل يدفع ٧٢٢١٣٫٣٠.
//   سعر المورد المسجّل (٤٩٥٠٠) بيان مرجعي — مش مبلغ الصرف (moneyrule: المالك = النسبة × الناولون).
const H = require('./_evharness').boot('ujv-split-80-2-18');
const D = H.D, PL = require('../pricelayer'), TS = require('../tripsplit');
const assert = require('assert');
const PRICE = 61500, SUPPLIER = 49500;
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

// ١) النقلة المرجعية بالحرف
const sp = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-REF' });
assert.strictEqual(r2(sp.cost_budget), 49200, 'المالك ٨٠٪ × ٦١٥٠٠ = ٤٩٢٠٠ — الفعلي ' + sp.cost_budget);
assert.strictEqual(r2(sp.insurance_reserved), 7995, 'التأمين ١٣٪ × ٦١٥٠٠ = ٧٩٩٥ — الفعلي ' + sp.insurance_reserved);
// ١ يناير ٢٠٢٧ (قرار محمد): الوكيل ٢٪ × نصيب العربية (٤٩٬٢٠٠) = ٩٨٤ — مش ٢٪ × سعر العميل.
assert.strictEqual(r2(sp.agent), r2(sp.cost_budget * 0.02), 'الوكيل ٢٪ × نصيب العربية — الفعلي ' + sp.agent);
assert.strictEqual(r2(sp.admin), 1845, 'الإداري ٣٪ × ٦١٥٠٠ = ١٨٤٥ — الفعلي ' + sp.admin);
// ديزل = الباقي: العميل − المالك − الوكيل − التأمين (الفرق ٢٤٦ راح ديزل مع قاعدة الوكيل الجديدة).
assert.strictEqual(r2(sp.dizel_take), r2(sp.pre_vat - sp.cost_budget - sp.agent - sp.insurance_reserved), 'ديزل = الباقي — الفعلي ' + sp.dizel_take);
const dist = r2(sp.cost_budget + sp.insurance_reserved + sp.agent + sp.dizel_take);
assert.strictEqual(dist, r2(PRICE + sp.admin), 'هوية المجموع: مالك+تأمين+وكيل+ديزل = العميل + الإداري — الفعلي ' + dist);
assert.strictEqual(dist, 63345, 'وقبل الضريبة = ٦٣٣٤٥ — الفعلي ' + dist);
const vat = r2(dist * 0.14), total = r2(dist + vat);
assert.strictEqual(vat, 8868.3, 'ضريبة ١٤٪ = ٨٨٦٨٫٣٠ — الفعلي ' + vat);
assert.strictEqual(total, 72213.3, 'العميل يدفع ٧٢٢١٣٫٣٠ — الفعلي ' + total);

// ٢) نفس الموديل على سعر تاني — الهوية تفضل ماسكة
const sp2 = PL.splitPrice(10000, 'single', 6000, 0, null, { operation: 'OP-T2' });
assert.strictEqual(r2(sp2.cost_budget), 8000, 'المالك ٨٠٪ × ١٠٠٠٠ = ٨٠٠٠ — الفعلي ' + sp2.cost_budget);
assert.strictEqual(r2(sp2.insurance_reserved), 1300, 'تأمين ١٣٪ × ١٠٠٠٠ = ١٣٠٠ — الفعلي ' + sp2.insurance_reserved);
// ١ يناير ٢٠٢٧ (قرار محمد): وكيل ٢٪ × نصيب العربية (٨٬٠٠٠) = ١٦٠.
assert.strictEqual(r2(sp2.agent), r2(sp2.cost_budget * 0.02), 'وكيل ٢٪ × نصيب العربية — الفعلي ' + sp2.agent);
assert.strictEqual(r2(sp2.admin), 300, 'إداري ٣٪ × ١٠٠٠٠ = ٣٠٠ — الفعلي ' + sp2.admin);
assert.strictEqual(r2(sp2.dizel_take), r2(sp2.pre_vat - sp2.cost_budget - sp2.agent - sp2.insurance_reserved), 'ديزل = الباقي — الفعلي ' + sp2.dizel_take);
assert.strictEqual(r2(sp2.cost_budget + sp2.insurance_reserved + sp2.agent + sp2.dizel_take), 10300, 'الهوية على ١٠٠٠٠/٦٠٠٠: ١٠٢٢٥ — الفعلي ' + r2(sp2.cost_budget + sp2.insurance_reserved + sp2.agent + sp2.dizel_take));

// ٣) قسط تأمين مكتوب على النقلة بيكسب على النسبة، والهوية لسه ماسكة
const sp3 = PL.splitPrice(PRICE, 'single', SUPPLIER, 1500, null, { operation: 'OP-INS' });
assert.strictEqual(r2(sp3.insurance_reserved), 1500, 'القسط المكتوب هو المحجوز — الفعلي ' + sp3.insurance_reserved);
assert.strictEqual(r2(sp3.cost_budget), 49200, 'القسط مابيلمسش نصيب المالك');
assert.strictEqual(r2(sp3.cost_budget + sp3.insurance_reserved + sp3.agent + sp3.dizel_take), 63345, 'الهوية ماسكة مع القسط المكتوب — الفعلي ' + r2(sp3.cost_budget + sp3.insurance_reserved + sp3.agent + sp3.dizel_take));

// ٤) النسب من الإعدادات (مش محفورة في الكود)
D.setSetting('truck_pct', 0.75); D.bump();
const sp4 = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-SET' });
assert.strictEqual(r2(sp4.cost_budget), 46125, 'بعد الإعداد ٧٥٪: المالك ٧٥٪ × ٦١٥٠٠ = ٤٦١٢٥ — الفعلي ' + sp4.cost_budget);
assert.strictEqual(r2(sp4.cost_budget + sp4.insurance_reserved + sp4.agent + sp4.dizel_take), 63345, 'والهوية لسه ماسكة على الناولون ٦١٥٠٠ — الفعلي ' + r2(sp4.cost_budget + sp4.insurance_reserved + sp4.agent + sp4.dizel_take));
D.setSetting('truck_pct', 0.80); D.bump();

console.log('UJ-SPLIT-80-2-18 PASS ' + JSON.stringify({ ref: { owner: r2(sp.cost_budget), ins: r2(sp.insurance_reserved), agent: r2(sp.agent), admin: r2(sp.admin), diesel: r2(sp.dizel_take), pre_vat: dist, vat, total } }));
H.done();
