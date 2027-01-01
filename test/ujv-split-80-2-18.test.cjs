// UJ-SPLIT-B-OWNER-80 — نموذج الأساس B بالموديل المقفول (١ يناير ٢٠٢٧).
//   المالك بياخد **سعر العربية المسجّل زي ما هو** · B = سعر العربية ÷ نسبة المالك (٠٫٨)
//   · التأمين = ١٣٪ × B · الوكيل = ٢٪ × نصيب العربية · الإداري = ٣٪ × سعر العميل فوق · ديزل = الباقي.
//   القديم (المالك ٨٠٪ من سعر العميل، والوكيل ٢٪ × السعر) محفوظ في test/SKIP-legacy-ujv-split-80-2-18.test.cjs
//   الأرقام: عميل ٦٥٬٠٠٠ · عربية ٥٠٬٠٠٠ ⇒ B ٦٢٬٥٠٠ · تأمين ٨٬١٢٥ · وكيل ١٬٠٠٠ · إداري ١٬٩٥٠ · قبل الضريبة ٦٦٬٩٥٠.
const H = require('./_evharness').boot('ujv-split-80-2-18');
const D = H.D, PL = require('../pricelayer');
const assert = require('assert');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const PRICE = 65000, SUPPLIER = 50000, OWNER_PCT = 0.8, INS_PCT = 0.13, AGENT_PCT = 0.02, ADMIN_PCT = 0.03;
const B = r2(SUPPLIER / OWNER_PCT);

const sp = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-REF' });
assert.ok(sp.ok, 'القسمة رجعت — ' + (sp.code || ''));
assert.strictEqual(r2(sp.base_b), B, 'الأساس B = ٥٠٬٠٠٠ ÷ ٠٫٨ = ٦٢٬٥٠٠ — الفعلي ' + sp.base_b);
assert.strictEqual(r2(sp.cost_budget), SUPPLIER, 'المالك بياخد سعر العربية المسجّل ٥٠٬٠٠٠ — الفعلي ' + sp.cost_budget);
assert.strictEqual(r2(sp.owner_net), SUPPLIER, 'ونصيبه الصافي ٥٠٬٠٠٠ — الفعلي ' + sp.owner_net);
assert.strictEqual(r2(sp.insurance_reserved), r2(B * INS_PCT), 'التأمين = ١٣٪ × B = ٨٬١٢٥ — الفعلي ' + sp.insurance_reserved);
assert.strictEqual(r2(sp.insurance_reserved), 8125, 'والتأمين ٨٬١٢٥ بالظبط');
assert.strictEqual(r2(sp.agent), r2(SUPPLIER * AGENT_PCT), 'الوكيل = ٢٪ × نصيب العربية = ١٬٠٠٠ — الفعلي ' + sp.agent);
assert.strictEqual(r2(sp.agent), 1000, 'والوكيل ١٬٠٠٠ بالظبط (مش ٢٪ × ٦٥٬٠٠٠ = ١٬٣٠٠)');
assert.strictEqual(r2(sp.admin), r2(PRICE * ADMIN_PCT), 'الإداري = ٣٪ × سعر العميل = ١٬٩٥٠ — الفعلي ' + sp.admin);
assert.strictEqual(r2(sp.pre_vat), 66950, 'قبل الضريبة = ٦٥٬٠٠٠ + ١٬٩٥٠ = ٦٦٬٩٥٠ — الفعلي ' + sp.pre_vat);
assert.strictEqual(r2(sp.dizel_take), r2(sp.pre_vat - sp.cost_budget - sp.agent - sp.insurance_reserved), 'ديزل = الباقي — الفعلي ' + sp.dizel_take);
assert.strictEqual(r2(sp.dizel_take), 7825, 'وديزل = ٦٦٬٩٥٠ − ٥٠٬٠٠٠ − ١٬٠٠٠ − ٨٬١٢٥ = ٧٬٨٢٥ — الفعلي ' + sp.dizel_take);
const dist = r2(sp.cost_budget + sp.insurance_reserved + sp.agent + sp.dizel_take);
assert.strictEqual(dist, r2(sp.pre_vat), 'الهوية: مالك + تأمين + وكيل + ديزل = قبل الضريبة — الفعلي ' + dist);
assert.strictEqual(r2(sp.vat), r2(r2(sp.pre_vat) * 0.14), 'الضريبة ١٤٪ × قبل الضريبة = ٩٬٣٧٣ — الفعلي ' + sp.vat);
assert.strictEqual(r2(sp.total), 76323, 'العميل يدفع ٧٦٬٣٢٣ — الفعلي ' + sp.total);

// النقلة التانية بنفس القاعدة (تجميد مش تكرار): نفس المدخلات ⇒ نفس الأرقام
const sp2 = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-REF2' });
assert.strictEqual(r2(sp2.dizel_take), r2(sp.dizel_take), 'نفس المدخلات ⇒ نفس نصيب ديزل');
console.log('UJ-SPLIT-B-OWNER-80 PASS ' + JSON.stringify({ owner: r2(sp.cost_budget), ins: r2(sp.insurance_reserved), agent: r2(sp.agent), diesel: r2(sp.dizel_take), pre_vat: r2(sp.pre_vat) }));
H.done();
