// UJ-SPLIT-80-2-18 — قرار محمد ٢٨ ديسمبر ٢٠٢٦ (النهائي): **العربية مش نسبة — بتاخد سعرها المتفق بالظبط**،
// والنسب بتتطبق على الباقي: الباقي = سعر النقل − سعر العربية ⇒ منه وكيل ٢٪ (من سعر النقل) · تأمين لو فيه بوليصة ·
// والباقي ديزل. والإداري ٣٪ **فوق** على سعر النقل. المصاريف والعطلات بنود على الفاتورة، مش في القسمة.
// الـ٨٠/٢/١٨ افتراضيات في الإعدادات (truck_pct · agent_commission_pct · diesel_pct) وبتشتغل لما مفيش سعر مورد مسجّل.
const H = require('./_evharness').boot('ujv-split-80-2-18');
const D = H.D, PL = require('../pricelayer'), TS = require('../tripsplit');
const assert = require('assert');
const PRICE = 61500, SUPPLIER = 49500;
const r2 = (x) => Math.round(x * 100) / 100;
// ١) المثال المرجعي: ٦١٥٠٠ · مورد ٤٩٥٠٠ · إداري ٣٪
let sp = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-REF' });
assert.strictEqual(r2(sp.cost_budget), 49500, 'العربية بتاخد سعرها المتفق ٤٩٥٠٠ بالظبط — الفعلي ' + sp.cost_budget);
assert.strictEqual(r2(sp.agent), 1230, 'الوكيل ٢٪ من سعر النقل = ١٢٣٠ — الفعلي ' + sp.agent);
assert.strictEqual(r2(sp.dizel_take), 10770, 'ديزل = الباقي ١٢٠٠٠ − ١٢٣٠ = ١٠٧٧٠ — الفعلي ' + sp.dizel_take);
assert.strictEqual(r2(sp.admin), 1845, 'الإداري ٣٪ فوق على سعر النقل = ١٨٤٥ — الفعلي ' + sp.admin);
assert.strictEqual(r2(sp.cost_budget + sp.agent + sp.dizel_take), PRICE, 'التلاتة = سعر النقل ٦١٥٠٠ بالظبط');
assert.strictEqual(r2(sp.cost_budget + sp.agent + sp.dizel_take + sp.admin), 63345, 'والأربعة = قبل الضريبة ٦٣٣٤٥');
// ٢) من غير سعر مورد مسجّل ⇒ الافتراضيات ٨٠/٢/١٨
const noCost = PL.splitPrice(PRICE, 'single', null, 0, null, { operation: 'OP-NOC' });
assert.strictEqual(r2(noCost.cost_budget), 49200, 'من غير مورد: العربية ٨٠٪ = ٤٩٢٠٠ — الفعلي ' + noCost.cost_budget);
assert.strictEqual(r2(noCost.dizel_take), 11070, 'وديزل = الباقي ١٨٪ = ١١٠٧٠ — الفعلي ' + noCost.dizel_take);
// ٣) التأمين بيتخصم من الباقي قبل ديزل لما بيروح لشركة تأمين
const withIns = PL.splitPrice(PRICE, 'single', SUPPLIER, 1500, null, { operation: 'OP-INS', insuranceToInsurer: true });
assert.strictEqual(r2(withIns.cost_budget), 49500, 'التأمين مابيلمسش نصيب العربية');
assert.strictEqual(r2(withIns.dizel_take), 9270, 'ديزل = ٦١٥٠٠ − ٤٩٥٠٠ − ١٢٣٠ − ١٥٠٠ = ٩٢٧٠ (القسط بيروح لشركة التأمين) — الفعلي ' + withIns.dizel_take);
// ٤) النسب من الإعدادات — بتسري من غير كود على حالة «من غير سعر مورد»
D.setSetting('truck_pct', 0.75); D.setSetting('diesel_pct', 0.23); D.bump();
const cfg = TS.cfg();
assert.strictEqual(+cfg.diesel_margin_pct, 0.23, 'نسبة ديزل اتقرت من الإعدادات — الفعلي ' + cfg.diesel_margin_pct);
const sp2 = PL.splitPrice(PRICE, 'single', null, 0, null, { operation: 'OP-SET' });
assert.strictEqual(r2(sp2.cost_budget), 46125, 'بعد الإعداد: العربية ٧٥٪ = ٤٦١٢٥ — الفعلي ' + sp2.cost_budget);
assert.strictEqual(r2(sp2.dizel_take), 14145, 'وديزل ٢٣٪ = ١٤١٤٥ — الفعلي ' + sp2.dizel_take);
// ٥) ومع سعر مورد مسجّل: النسب مابتمسّش نصيب العربية
const sp3 = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-SET2' });
assert.strictEqual(r2(sp3.cost_budget), 49500, 'العربية سعرها بالظبط حتى بعد تغيير الإعداد — الفعلي ' + sp3.cost_budget);
D.setSetting('truck_pct', 0.80); D.setSetting('diesel_pct', 0.18); D.bump();
console.log('UJ-SPLIT-80-2-18 PASS ' + JSON.stringify({ ref: { truck: r2(sp.cost_budget), agent: r2(sp.agent), diesel: r2(sp.dizel_take), admin: r2(sp.admin), pre_vat: r2(sp.cost_budget + sp.agent + sp.dizel_take + sp.admin) }, no_cost: { truck: r2(noCost.cost_budget), diesel: r2(noCost.dizel_take) }, with_insurer: r2(withIns.dizel_take), settings: { truck: r2(sp2.cost_budget), diesel: r2(sp2.dizel_take) } }));
H.done();
