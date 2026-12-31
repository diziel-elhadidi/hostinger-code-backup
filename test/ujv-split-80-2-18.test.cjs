// UJ-SPLIT-80-2-18 — موديل **١٠٣** (قرار محمد ٣١ ديسمبر ٢٠٢٦ · رسالة 322853570 · باتش e4fc0ca4 وa711e2a4):
//   الأساس B = سعر المالك ÷ ٠٫٨٠ · تأمين ١٣٪ من B · وكيل ٢٪ من B · الإداري ٣٪ من B **جوّه نصيب ديزل** ·
//   ديزل الصافية = الباقي بعد المالك والتأمين والوكيل والإداري.
//   الهوية اللي أي فرق جنيه فيها يفشل التيست: (مالك + تأمين + وكيل + ديزل + إداري) = سعر العميل.
//
//   تغيير الأرقام في الملف ده (قرار محمد ٣١ ديسمبر · MONEY-CLIENT-PRICE-103 · e4fc0ca4 · a711e2a4):
//     القديم (owner-net-80): مالك ٣٩٦٠٠ · تأمين ٦٤٣٥ · وكيل ٩٩٠ · إداري ١٨٤٥ · ديزل ١٦٣٢٠ · قبل الضريبة ٦٣٣٤٥ · إجمالي ٧٢٢١٣٫٣٠
//     الجديد (موديل ١٠٣):     مالك ٤٩٥٠٠ · تأمين ٨٠٤٣٫٧٥ · وكيل ١٢٣٧٫٥٠ · إداري ١٨٥٦٫٢٥ · ديزل ٨٦٢٫٥٠ · قبل الضريبة ٦١٥٠٠ · إجمالي ٧٠١١٠
//     السبب: المالك بياخد سعره المسجّل (مش ٨٠٪ منه)، والأنصبة بقت نسبة من الأساس B، والإداري بقى بند جوّه
//     نصيب ديزل مش سطر على الفاتورة.
const H = require('./_evharness').boot('ujv-split-80-2-18');
const D = H.D, PL = require('../pricelayer');
const assert = require('assert');
let _checks = 0;
{ const _se = assert.strictEqual.bind(assert); assert.strictEqual = function (a, b, m) { _checks++; return _se(a, b, m); }; }
const PRICE = 61500, SUPPLIER = 49500;
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
// ٣١ ديسمبر ٢٠٢٦: الأرقام المرجعية بتاعت الموديل ١٠٣ فيها تأمين ⇒ مفتاح القسط لازم يكون مفتوح (الافتراضي مقفول).
try { D.setSetting('insurance_premium', 'on'); D.bump(); } catch (e) { }

// ١) النقلة المرجعية — الأرقام الجديدة محسوبة من المحرك ومتحقق منها بالهوية
const sp = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-REF' });
assert.strictEqual(r2(sp.cost_budget), 49500, 'المالك بياخد سعره المسجّل ٤٩٥٠٠ — الفعلي ' + sp.cost_budget);
assert.strictEqual(r2(sp.insurance_reserved), 8043.75, 'التأمين ١٣٪ × الأساس (٦١٨٧٥) = ٨٠٤٣٫٧٥ — الفعلي ' + sp.insurance_reserved);
assert.strictEqual(r2(sp.agent), 1237.5, 'الوكيل ٢٪ × الأساس = ١٢٣٧٫٥٠ — الفعلي ' + sp.agent);
assert.strictEqual(r2(sp.admin), 1856.25, 'الإداري ٣٪ × الأساس = ١٨٥٦٫٢٥ (جوّه نصيب ديزل) — الفعلي ' + sp.admin);
assert.strictEqual(r2(sp.dizel_take), 862.5, 'ديزل الصافية = الباقي ٨٦٢٫٥٠ — الفعلي ' + sp.dizel_take);
const dist = r2(sp.cost_budget + sp.insurance_reserved + sp.agent + sp.dizel_take + sp.admin);
assert.strictEqual(dist, r2(PRICE), 'هوية المجموع: مالك+تأمين+وكيل+ديزل+إداري = سعر العميل — الفعلي ' + dist);
assert.strictEqual(r2(sp.invoice), 61500, 'الفاتورة = سعر العميل ٦١٥٠٠ (مفيش إداري فوقه) — الفعلي ' + sp.invoice);
const vat = r2(PRICE * 0.14), total = r2(PRICE + vat);
assert.strictEqual(vat, 8610, 'ضريبة ١٤٪ على ٦١٥٠٠ = ٨٦١٠ — الفعلي ' + vat);
assert.strictEqual(total, 70110, 'العميل يدفع ٧٠١١٠ — الفعلي ' + total);

// ٢) نفس الموديل على سعر تاني — الهوية تفضل ماسكة
//   القديم: مالك ٤٨٠٠ · تأمين ٧٨٠ · وكيل ١٢٠ · إداري ٣٠٠ · ديزل ٤٦٠٠ · الهوية ١٠٣٠٠
//   الجديد: مالك ٦٠٠٠ · تأمين ٩٧٥ · وكيل ١٥٠ · إداري ٢٢٥ · ديزل ٢٦٥٠ · الهوية ١٠٠٠٠ (المالك بياخد سعره، والإداري جوّه ديزل)
const sp2 = PL.splitPrice(10000, 'single', 6000, 0, null, { operation: 'OP-T2' });
assert.strictEqual(r2(sp2.cost_budget), 6000, 'المالك ٦٠٠٠ — الفعلي ' + sp2.cost_budget);
assert.strictEqual(r2(sp2.insurance_reserved), 975, 'تأمين ١٣٪ × ٧٥٠٠ = ٩٧٥ — الفعلي ' + sp2.insurance_reserved);
assert.strictEqual(r2(sp2.agent), 150, 'وكيل ٢٪ × ٧٥٠٠ = ١٥٠ — الفعلي ' + sp2.agent);
assert.strictEqual(r2(sp2.admin), 225, 'إداري ٣٪ × ٧٥٠٠ = ٢٢٥ — الفعلي ' + sp2.admin);
assert.strictEqual(r2(sp2.dizel_take), 2650, 'ديزل الصافية ٢٦٥٠ — الفعلي ' + sp2.dizel_take);
assert.strictEqual(r2(sp2.cost_budget + sp2.insurance_reserved + sp2.agent + sp2.dizel_take + sp2.admin), 10000, 'الهوية على ١٠٠٠٠ — الفعلي ' + r2(sp2.cost_budget + sp2.insurance_reserved + sp2.agent + sp2.dizel_take + sp2.admin));

// ٣) قسط تأمين مكتوب على النقلة بيكسب على النسبة، والهوية لسه ماسكة
//   القديم: القسط ١٥٠٠ كان بيتجاهل في مسار سعر المورد (عيب INS-WRITTEN-IGNORED اتصلح في نفس الباتش)
//   الجديد: المحجوز ١٥٠٠ · ديزل ٧٤٠٦٫٢٥ · الهوية ٦١٥٠٠
const sp3 = PL.splitPrice(PRICE, 'single', SUPPLIER, 1500, null, { operation: 'OP-INS' });
assert.strictEqual(r2(sp3.insurance_reserved), 1500, 'القسط المكتوب هو المحجوز — الفعلي ' + sp3.insurance_reserved);
assert.strictEqual(r2(sp3.cost_budget), 49500, 'القسط مابيلمسش نصيب المالك — الفعلي ' + sp3.cost_budget);
assert.strictEqual(r2(sp3.dizel_take), 7406.25, 'ديزل = ٦١٥٠٠ − ٤٩٥٠٠ − ١٥٠٠ − ١٢٣٧٫٥٠ − ١٨٥٦٫٢٥ = ٧٤٠٦٫٢٥ — الفعلي ' + sp3.dizel_take);
assert.strictEqual(r2(sp3.cost_budget + sp3.insurance_reserved + sp3.agent + sp3.dizel_take + sp3.admin), 61500, 'الهوية ماسكة مع القسط المكتوب — الفعلي ' + r2(sp3.cost_budget + sp3.insurance_reserved + sp3.agent + sp3.dizel_take + sp3.admin));

// ٤) النسب من الإعدادات (مش محفورة في الكود)
//   القديم: مالك ٣٧١٢٥ (٧٥٪ × المورد) · الجديد: المالك سعره ٤٩٥٠٠، والأساس B = ٤٩٥٠٠ ÷ ٠٫٧٥ = ٦٦٠٠٠ ⇒ تأمين ٨٥٨٠ · وكيل ١٣٢٠ · إداري ١٩٨٠ · ديزل ١٢٠
D.setSetting('truck_pct', 0.75); D.bump();
const sp4 = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-SET' });
assert.strictEqual(r2(sp4.cost_budget), 49500, 'المالك سعره المسجّل مهما كانت النسبة — الفعلي ' + sp4.cost_budget);
assert.strictEqual(r2(sp4.insurance_reserved), 8580, 'تأمين ١٣٪ × ٦٦٠٠٠ = ٨٥٨٠ — الفعلي ' + sp4.insurance_reserved);
assert.strictEqual(r2(sp4.dizel_take), 120, 'ديزل ١٢٠ — الفعلي ' + sp4.dizel_take);
assert.strictEqual(r2(sp4.cost_budget + sp4.insurance_reserved + sp4.agent + sp4.dizel_take + sp4.admin), 61500, 'والهوية لسه ماسكة — الفعلي ' + r2(sp4.cost_budget + sp4.insurance_reserved + sp4.agent + sp4.dizel_take + sp4.admin));
D.setSetting('truck_pct', 0.80); D.bump();

console.log('UJ-SPLIT-80-2-18 PASS ' + JSON.stringify({ ref: { owner: r2(sp.cost_budget), ins: r2(sp.insurance_reserved), agent: r2(sp.agent), admin: r2(sp.admin), diesel: r2(sp.dizel_take) }, checks: _checks }));
H.done(null, { pass: _checks });
