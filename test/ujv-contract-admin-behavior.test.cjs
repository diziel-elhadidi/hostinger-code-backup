// ٣١ ديسمبر ٢٠٢٦ (موديل ١٠٣ · e4fc0ca4): في النقلة **الفردية** الإداري بقى ٣٪ × الأساس B (مش ٣٪ × سعر العميل)
//   وجوّه نصيب ديزل، فالفاتورة = سعر العميل. فرع **العقد** زي ما هو (فرق لا نسبة — قرار ١٠ ديسمبر).
//   القديم: فردية ⇒ إداري ٣٠٠ · فاتورة ١٠٬٣٠٠ · الجديد: إداري ٢٦٢٫٥٠ · فاتورة ١٠٬٠٠٠
//   السبب: «الإداري جوّه الـ٨٠٠» (322895746) — الباتش a711e2a4.
// UJ-CONTRACT-ADMIN-BEHAVIOR — ٢٨ ديسمبر ٢٠٢٦ (main ٤:٢٨م): الإداري ٣٪ × P بينطبق على نقلة **العقد** كمان،
// وبيزيد فوق سعر العميل (سطر مستقل). ده فحص سلوكي بالأرقام — مش قراءة نص ملف.
const H = require('./_evharness').boot('ujv-contract-admin');
const D = H.D, PL = require('../pricelayer'), assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
// ١) عقد: سعر ١٠٬٠٠٠ · مورد ٧٬٠٠٠ ⇒ إداري ٣٠٠ وفاتورة ١٠٬٣٠٠
const c = PL.splitPrice(10000, 'contract', 7000, 0, null, { operation: 'OP-CON', by: 't' });
assert.strictEqual(r2(c.admin), 300, 'إداري العقد ٣٪ × ١٠٬٠٠٠ = ٣٠٠ — الفعلي ' + c.admin);
assert.strictEqual(r2(c.invoice), 10300, 'الفاتورة = ١٠٬٠٠٠ + ٣٠٠ = ١٠٬٣٠٠ — الفعلي ' + c.invoice);
assert.strictEqual(r2(c.cost_budget), 10100, 'ميزانية الناقل = العقد + الإداري − الوكيل = ١٠٬١٠٠ — الفعلي ' + c.cost_budget);
// ٢) نقلة فردية بنفس الأرقام: نفس الإداري (من الإعدادات) وسعر المورد بالظبط
const s = PL.splitPrice(10000, 'single', 7000, 0, null, { operation: 'OP-SIN', by: 't' });
assert.strictEqual(r2(s.admin), 262.5, 'إداري النقلة الفردية ٣٪ × الأساس (٨٬٧٥٠) = ٢٦٢٫٥٠ — الفعلي ' + s.admin);
assert.strictEqual(r2(s.cost_budget), 7000, 'ميزانية الناقل = سعر المورد بالظبط — الفعلي ' + s.cost_budget);
assert.strictEqual(r2(s.invoice), 10000, 'الفاتورة = سعر العميل ١٠٬٠٠٠ (الإداري جوّه ديزل) — الفعلي ' + s.invoice);
// ٣) تغيير الإعداد بيغيّر الاتنين (مفيش نسبة مكتوبة في الكود)
D.setSetting('admin_fee_pct', 0.05); if (D.bump) D.bump();
const c2 = PL.splitPrice(10000, 'contract', 7000, 0, null, { operation: 'OP-C2', by: 't' });
assert.strictEqual(r2(c2.admin), 500, 'بعد تغيير الإعداد لـ٥٪: إداري العقد ٥٠٠ — الفعلي ' + c2.admin);
assert.strictEqual(r2(c2.invoice), 10500, 'والفاتورة ١٠٬٥٠٠ — الفعلي ' + c2.invoice);
console.log('UJ-CONTRACT-ADMIN-BEHAVIOR PASS ' + JSON.stringify({ contract: { admin: 300, invoice: 10300, truck: 10100 }, single: { admin: 262.5, invoice: 10000, truck: 7000 }, after_5pct: { admin: 500, invoice: 10500 } }));
H.done(null, { pass: 7 });
