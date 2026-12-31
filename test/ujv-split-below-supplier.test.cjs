// UJ-SPLIT-BELOW-SUPPLIER — أمر main ٢٨ ديسمبر: البند لازم يتقفل بتست يثبت **التنبيه والتسجيل في التدقيق**،
// مش القسمة بس. الحالة: سعر مورد مسجّل **أعلى** من نصيب العربية من النسبة الافتراضية (٨٠٪).
//   ٦١٥٠٠ × ٨٠٪ = ٤٩٢٠٠ مقابل مورد ٤٩٥٠٠ ⇒ نقص ٣٠٠ ⇒ تحذير + صف تدقيق.
//   والقسمة الفعلية بتفضل سعر المورد بالظبط (العربية ٤٩٥٠٠) — التحذير تشخيصي مش تعديل.
const H = require('./_evharness').boot('ujv-split-below-supplier');
const D = H.D, PL = require('../pricelayer');
const assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
const PRICE = 61500, SUPPLIER = 49500;
// ١) الحالة اللي فيها نقص: التحذير موجود وبالأرقام
const sp = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-BELOW' });
assert.ok(sp.warn_below_supplier, 'فيه تحذير SPLIT-BELOW-SUPPLIER — الفعلي ' + JSON.stringify(sp.warn_below_supplier));
assert.strictEqual(sp.warn_below_supplier.code, 'SPLIT-BELOW-SUPPLIER', 'كود التحذير');
assert.strictEqual(r2(sp.warn_below_supplier.truck_share), 49200, 'نصيب العربية من النسبة ٨٠٪ = ٤٩٢٠٠ — الفعلي ' + sp.warn_below_supplier.truck_share);
assert.strictEqual(r2(sp.warn_below_supplier.supplier), 49500, 'سعر المورد المسجّل ٤٩٥٠٠');
assert.strictEqual(r2(sp.warn_below_supplier.shortfall), 300, 'الفرق ٣٠٠ — الفعلي ' + sp.warn_below_supplier.shortfall);
assert.strictEqual(sp.warn_below_supplier.operation, 'OP-BELOW', 'التحذير مربوط بكود النقلة');
assert.strictEqual(r2(sp.cost_budget), 49500, 'والقسمة الفعلية بتحاسب سعر المورد بالظبط (٤٩٥٠٠)');
// ٢) صف التدقيق: اتسجل بالفرق والطرفين
const aud = D.db.prepare("SELECT * FROM audit WHERE action='split_below_supplier' ORDER BY id DESC LIMIT 1").get();
assert.ok(aud, 'التحذير اتسجل في سجل التدقيق');
assert.strictEqual(String(aud.code), 'OP-BELOW', 'التدقيق على كود النقلة — الفعلي ' + (aud && aud.code));
const det = (() => { try { return JSON.parse(aud.detail || '{}'); } catch (e) { return {}; } })();
assert.strictEqual(r2(det.shortfall), 300, 'الفرق ٣٠٠ مسجّل في التدقيق — الفعلي ' + JSON.stringify(det).slice(0, 120));
assert.strictEqual(r2(det.supplier), 49500, 'سعر المورد مسجّل في التدقيق');
// ٣) مورد أقل من النسبة ⇒ مفيش تحذير ولا صف
const before = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='split_below_supplier'").get().n;
const okSp = PL.splitPrice(PRICE, 'single', 45000, 0, null, { operation: 'OP-FINE' });
assert.strictEqual(okSp.warn_below_supplier, null, 'مورد ٤٥٠٠٠ أقل من ٤٩٢٠٠ ⇒ مفيش تحذير');
const after = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='split_below_supplier'").get().n;
assert.strictEqual(Number(after), Number(before), 'ومفيش صف تدقيق جديد — ' + before + '⇒' + after);
console.log('UJ-SPLIT-BELOW-SUPPLIER PASS ' + JSON.stringify({ truck_pct_share: r2(sp.warn_below_supplier.truck_share), supplier: r2(sp.warn_below_supplier.supplier), shortfall: r2(sp.warn_below_supplier.shortfall), audit_rows: Number(after), actual_truck: r2(sp.cost_budget) }));
H.done(null, { pass: 13 });   // 2026-12-31 (أمر main): إعلان عدد الفحوص — الهارنس بيرفض صفر فحوص
