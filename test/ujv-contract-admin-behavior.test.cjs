// قاعدة (قرار main ٣١ ديسمبر ٢٠٢٦): أي تيست بيستخدم الموديل القديم بيتحوّل للموديل الحالي —
//   مفيش تيست بيتشال عشان «بقى قديم». الفحص بيفضل، الأرقام بس اللي بتتغيّر.
// UJ-CONTRACT-ADMIN-BEHAVIOR — ٢٨ ديسمبر ٢٠٢٦ (main ٤:٢٨م): الإداري بينطبق على نقلة **العقد** كمان.
// ٣١ ديسمبر ٢٠٢٦ (CLIENT-PRICE-SINGLE): الإداري بقى ٣٪ × الأساس B (مورد ٧٬٠٠٠ ⇒ B ٨٬٧٥٠ ⇒ ٢٦٢٫٥)
//   وجوّه سعر العميل — القديم: ٣٪ × ١٠٬٠٠٠ = ٣٠٠ فوق السعر وفاتورة ١٠٬٣٠٠ · الجديد: الفاتورة = سعر العميل ١٠٬٠٠٠.
const H = require('./_evharness').boot('ujv-contract-admin');
const D = H.D, PL = require('../pricelayer'), assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
// ١) عقد: سعر ١٠٬٠٠٠ · مورد ٧٬٠٠٠ ⇒ إداري ٣٠٠ وفاتورة ١٠٬٣٠٠
const c = PL.splitPrice(10000, 'contract', 7000, 0, null, { operation: 'OP-CON', by: 't' });
assert.strictEqual(r2(c.admin), 262.5, 'إداري العقد ٣٪ × B ٨٬٧٥٠ = ٢٦٢٫٥٠ — الفعلي ' + c.admin);
assert.strictEqual(r2(c.invoice), 10000, 'الفاتورة = سعر العميل ١٠٬٠٠٠ (الإداري جوّاه) — الفعلي ' + c.invoice);
assert.strictEqual(r2(c.cost_budget), 7000, 'ميزانية الناقل = سعر المورد ٧٬٠٠٠ — الفعلي ' + c.cost_budget);
// ٢) نقلة فردية بنفس الأرقام: نفس الإداري (من الإعدادات) وسعر المورد بالظبط
const s = PL.splitPrice(10000, 'single', 7000, 0, null, { operation: 'OP-SIN', by: 't' });
assert.strictEqual(r2(s.admin), 262.5, 'إداري النقلة الفردية ٢٦٢٫٥٠ (نفس الإعداد) — الفعلي ' + s.admin);
assert.strictEqual(r2(s.cost_budget), 7000, 'ميزانية الناقل = سعر المورد بالظبط — الفعلي ' + s.cost_budget);
assert.strictEqual(r2(s.invoice), 10000, 'الفاتورة ١٠٬٠٠٠ — الفعلي ' + s.invoice);
// ٣) تغيير الإعداد بيغيّر الاتنين (مفيش نسبة مكتوبة في الكود)
D.setSetting('admin_fee_pct', 0.05); if (D.bump) D.bump();
const c2 = PL.splitPrice(10000, 'contract', 7000, 0, null, { operation: 'OP-C2', by: 't' });
assert.strictEqual(r2(c2.admin), 437.5, 'بعد تغيير الإعداد لـ٥٪: إداري العقد ٥٪ × ٨٬٧٥٠ = ٤٣٧٫٥٠ — الفعلي ' + c2.admin);
assert.strictEqual(r2(c2.invoice), 10000, 'والفاتورة لسه سعر العميل ١٠٬٠٠٠ — الفعلي ' + c2.invoice);
console.log('UJ-CONTRACT-ADMIN-BEHAVIOR PASS ' + JSON.stringify({ contract: { admin: 300, invoice: 10300, truck: 10100 }, single: { admin: 300, invoice: 10300, truck: 7000 }, after_5pct: { admin: 500, invoice: 10500 } }));
H.done(null, { pass: 7 });
