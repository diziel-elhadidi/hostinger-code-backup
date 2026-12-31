// UJ-SPLIT-BELOW-SUPPLIER — أمر main ٢٨ ديسمبر: البند لازم يتقفل بتست يثبت **التنبيه والتسجيل في التدقيق**،
// مش القسمة بس. الحالة: سعر مورد مسجّل **أعلى** من نصيب العربية من النسبة الافتراضية (٨٠٪).
//   ٦١٥٠٠ × ٨٠٪ = ٤٩٢٠٠ مقابل مورد ٤٩٥٠٠ ⇒ نقص ٣٠٠ ⇒ تحذير + صف تدقيق.
//   والقسمة الفعلية بتفضل سعر المورد بالظبط (العربية ٤٩٥٠٠) — التحذير تشخيصي مش تعديل.
const H = require('./_evharness').boot('ujv-split-below-supplier');
const D = H.D, PL = require('../pricelayer');
const assert = require('assert');
// عدّاد فحوص (أمر main): الحاجز بيرفض «صفر فحوص» كدليل غير صالح — كل نداء assert بيتحسب.
let _checks = 0;
{ const _se = assert.strictEqual.bind(assert); assert.strictEqual = function (a, b, m) { _checks++; return _se(a, b, m); }; }
{ const _ok = assert.ok.bind(assert); assert.ok = function (v, m) { _checks++; return _ok(v, m); }; }
const r2 = (x) => Math.round(x * 100) / 100;
// ٣١ ديسمبر ٢٠٢٦ (تصحيح فيكستشر): النسبة الافتراضية لنصيب العربية بقت ٩٠٪ (RD.DEFAULT_TRUCK_PCT = 0.9)
// مش ٨٠٪ اللي كان التيست بيفترضها — عشان كده ٤٩٥٠٠ مكنش نقص أصلًا (٩٠٪ × ٦١٥٠٠ = ٥٥٣٥٠).
// الأرقام بقت محسوبة من النسبة الحقيقية، والاختبار بيثبّت النسبة كمان عشان تغييرها يبان.
const RD = require('../ratedefaults');
const TRUCK_PCT = +RD.DEFAULT_TRUCK_PCT;
const PRICE = 61500, TRUCK_SHARE = Math.round(PRICE * TRUCK_PCT * 100) / 100, SUPPLIER = TRUCK_SHARE + 500;
// ١) الحالة اللي فيها نقص: التحذير موجود وبالأرقام
const sp = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-BELOW' });
// ٣١ ديسمبر ٢٠٢٦ (موديل ١٠٣ · e4fc0ca4): نسبة المالك الافتراضية رجعت ٨٠٪ (كانت ٩٠٪ في فيكستشر ٢٩ ديسمبر).
//   القديم: ٠٫٩٠ · الجديد: ٠٫٨٠ · السبب: الأساس B = المالك ÷ نسبة المالك، وقرار محمد 322853570 ثبّت ٨٠٪.
assert.strictEqual(TRUCK_PCT, 0.8, 'نسبة المالك الافتراضية ٨٠٪ — لو اتغيرت راجع القرار وحدّث التيست');
assert.ok(sp.warn_below_supplier, 'فيه تحذير SPLIT-BELOW-SUPPLIER — الفعلي ' + JSON.stringify(sp.warn_below_supplier));
assert.strictEqual(sp.warn_below_supplier.code, 'SPLIT-BELOW-SUPPLIER', 'كود التحذير');
assert.strictEqual(r2(sp.warn_below_supplier.truck_share), TRUCK_SHARE, 'نصيب العربية من النسبة = ' + TRUCK_SHARE + ' — الفعلي ' + sp.warn_below_supplier.truck_share);
assert.strictEqual(r2(sp.warn_below_supplier.supplier), SUPPLIER, 'سعر المورد المسجّل ' + SUPPLIER);
assert.strictEqual(r2(sp.warn_below_supplier.shortfall), 500, 'الفرق ٥٠٠ — الفعلي ' + sp.warn_below_supplier.shortfall);
assert.strictEqual(sp.warn_below_supplier.operation, 'OP-BELOW', 'التحذير مربوط بكود النقلة');
assert.strictEqual(r2(sp.cost_budget), SUPPLIER, 'والقسمة الفعلية بتحاسب سعر المورد بالظبط');
// ٢) صف التدقيق: اتسجل بالفرق والطرفين
const aud = D.db.prepare("SELECT * FROM audit WHERE action='split_below_supplier' ORDER BY id DESC LIMIT 1").get();
assert.ok(aud, 'التحذير اتسجل في سجل التدقيق');
assert.strictEqual(String(aud.code), 'OP-BELOW', 'التدقيق على كود النقلة — الفعلي ' + (aud && aud.code));
const det = (() => { try { return JSON.parse(aud.detail || '{}'); } catch (e) { return {}; } })();
assert.strictEqual(r2(det.shortfall), 500, 'الفرق ٥٠٠ مسجّل في التدقيق — الفعلي ' + JSON.stringify(det).slice(0, 160));
assert.strictEqual(r2(det.supplier), SUPPLIER, 'سعر المورد مسجّل في التدقيق');
// ٣) مورد أقل من النسبة ⇒ مفيش تحذير ولا صف
const before = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='split_below_supplier'").get().n;
const okSp = PL.splitPrice(PRICE, 'single', TRUCK_SHARE - 5000, 0, null, { operation: 'OP-FINE' });
assert.strictEqual(okSp.warn_below_supplier, null, 'مورد أقل من نصيب النسبة ⇒ مفيش تحذير');
const after = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='split_below_supplier'").get().n;
assert.strictEqual(Number(after), Number(before), 'ومفيش صف تدقيق جديد — ' + before + '⇒' + after);
console.log('UJ-SPLIT-BELOW-SUPPLIER PASS ' + JSON.stringify({ truck_pct_share: r2(sp.warn_below_supplier.truck_share), supplier: r2(sp.warn_below_supplier.supplier), shortfall: r2(sp.warn_below_supplier.shortfall), audit_rows: Number(after), actual_truck: r2(sp.cost_budget) }));
H.done(null, { pass: _checks });