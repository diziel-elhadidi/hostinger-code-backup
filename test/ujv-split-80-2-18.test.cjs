// UJ-SPLIT-80-2-18 — موديل **owner-net-80** (قرار محمد ٣١ ديسمبر ٢٠٢٦ عبر main):
//   المالك ٨٠٪ من سعر المورد · التأمين ١٣٪ من سعر المورد · الوكيل ٢٪ من سعر المورد ·
//   الإداري ٣٪ فوق سعر العميل · ديزل = الباقي.
//   الهوية اللي أي فرق جنيه فيها يفشل التيست: (مالك + تأمين + وكيل + ديزل) = سعر العميل + الإداري.
// النقلة المرجعية (أرقام محمد): مورد ٤٩٥٠٠ · عميل ٦١٥٠٠ ⇒ مالك ٣٩٦٠٠ · تأمين ٦٤٣٥ · وكيل ٩٩٠ ·
//   إداري ١٨٤٥ · ديزل ١٦٣٢٠ · قبل الضريبة ٦٣٣٤٥ · ضريبة ١٤٪ ٨٨٦٨٫٣٠ · العميل يدفع ٧٢٢١٣٫٣٠.
const H = require('./_evharness').boot('ujv-split-80-2-18');
const D = H.D, PL = require('../pricelayer'), TS = require('../tripsplit');
const assert = require('assert');
// عدّاد فحوص (٣١ ديسمبر ٢٠٢٦، أمر main): الحاجز بيرفض «صفر فحوص» كدليل غير صالح.
// كل نداء assert.strictEqual بيتحسب — مفيش تغيير في السلوك، تسجيل بس.
let _checks = 0;
{ const _se = assert.strictEqual.bind(assert); assert.strictEqual = function (a, b, m) { _checks++; return _se(a, b, m); }; }
const PRICE = 61500, SUPPLIER = 49500;
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

// ١) النقلة المرجعية بالحرف
const sp = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-REF' });
assert.strictEqual(r2(sp.cost_budget), 39600, 'المالك ٨٠٪ × ٤٩٥٠٠ = ٣٩٦٠٠ — الفعلي ' + sp.cost_budget);
assert.strictEqual(r2(sp.insurance_reserved), 6435, 'التأمين ١٣٪ × ٤٩٥٠٠ = ٦٤٣٥ — الفعلي ' + sp.insurance_reserved);
assert.strictEqual(r2(sp.agent), 990, 'الوكيل ٢٪ × ٤٩٥٠٠ = ٩٩٠ — الفعلي ' + sp.agent);
assert.strictEqual(r2(sp.admin), 1845, 'الإداري ٣٪ × ٦١٥٠٠ = ١٨٤٥ — الفعلي ' + sp.admin);
assert.strictEqual(r2(sp.dizel_take), 16320, 'ديزل = الباقي ١٦٣٢٠ — الفعلي ' + sp.dizel_take);
const dist = r2(sp.cost_budget + sp.insurance_reserved + sp.agent + sp.dizel_take);
assert.strictEqual(dist, r2(PRICE + sp.admin), 'هوية المجموع: مالك+تأمين+وكيل+ديزل = العميل + الإداري — الفعلي ' + dist);
assert.strictEqual(dist, 63345, 'وقبل الضريبة = ٦٣٣٤٥ — الفعلي ' + dist);
const vat = r2(dist * 0.14), total = r2(dist + vat);
assert.strictEqual(vat, 8868.3, 'ضريبة ١٤٪ = ٨٨٦٨٫٣٠ — الفعلي ' + vat);
assert.strictEqual(total, 72213.3, 'العميل يدفع ٧٢٢١٣٫٣٠ — الفعلي ' + total);

// ٢) نفس الموديل على سعر تاني — الهوية تفضل ماسكة
const sp2 = PL.splitPrice(10000, 'single', 6000, 0, null, { operation: 'OP-T2' });
assert.strictEqual(r2(sp2.cost_budget), 4800, 'مالك ٨٠٪ × ٦٠٠٠ = ٤٨٠٠ — الفعلي ' + sp2.cost_budget);
assert.strictEqual(r2(sp2.insurance_reserved), 780, 'تأمين ١٣٪ × ٦٠٠٠ = ٧٨٠ — الفعلي ' + sp2.insurance_reserved);
assert.strictEqual(r2(sp2.agent), 120, 'وكيل ٢٪ × ٦٠٠٠ = ١٢٠ — الفعلي ' + sp2.agent);
assert.strictEqual(r2(sp2.admin), 300, 'إداري ٣٪ × ١٠٠٠٠ = ٣٠٠ — الفعلي ' + sp2.admin);
assert.strictEqual(r2(sp2.dizel_take), 4600, 'ديزل = ١٠٣٠٠ − ٤٨٠٠ − ٧٨٠ − ١٢٠ = ٤٦٠٠ — الفعلي ' + sp2.dizel_take);
assert.strictEqual(r2(sp2.cost_budget + sp2.insurance_reserved + sp2.agent + sp2.dizel_take), 10300, 'الهوية على ١٠٠٠٠: ١٠٣٠٠ — الفعلي ' + r2(sp2.cost_budget + sp2.insurance_reserved + sp2.agent + sp2.dizel_take));

// ٣) قسط تأمين مكتوب على النقلة بيكسب على النسبة، والهوية لسه ماسكة
const sp3 = PL.splitPrice(PRICE, 'single', SUPPLIER, 1500, null, { operation: 'OP-INS' });
assert.strictEqual(r2(sp3.insurance_reserved), 1500, 'القسط المكتوب هو المحجوز — الفعلي ' + sp3.insurance_reserved);
assert.strictEqual(r2(sp3.cost_budget), 39600, 'القسط مابيلمسش نصيب المالك');
assert.strictEqual(r2(sp3.cost_budget + sp3.insurance_reserved + sp3.agent + sp3.dizel_take), 63345, 'الهوية ماسكة مع القسط المكتوب — الفعلي ' + r2(sp3.cost_budget + sp3.insurance_reserved + sp3.agent + sp3.dizel_take));

// ٤) النسب من الإعدادات (مش محفورة في الكود)
D.setSetting('truck_pct', 0.75); D.bump();
const sp4 = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-SET' });
assert.strictEqual(r2(sp4.cost_budget), 37125, 'بعد الإعداد: مالك ٧٥٪ × ٤٩٥٠٠ = ٣٧١٢٥ — الفعلي ' + sp4.cost_budget);
assert.strictEqual(r2(sp4.cost_budget + sp4.insurance_reserved + sp4.agent + sp4.dizel_take), 63345, 'والهوية لسه ماسكة — الفعلي ' + r2(sp4.cost_budget + sp4.insurance_reserved + sp4.agent + sp4.dizel_take));
D.setSetting('truck_pct', 0.80); D.bump();

console.log('UJ-SPLIT-80-2-18 PASS ' + JSON.stringify({ ref: { owner: r2(sp.cost_budget), ins: r2(sp.insurance_reserved), agent: r2(sp.agent), admin: r2(sp.admin), diesel: r2(sp.dizel_take), pre_vat: dist, vat, total } }));
H.done(null, { pass: _checks });
