// UJ-DEFAULT-REAL-ROWS — الصف الجديد على invoices/fx_rates لازم يكون «حقيقي» افتراضيًا (قرار main ٢٨ ديسمبر)
// الفلتر شغال على برود بقرار محمد 268521746، فأي DEFAULT 1 بيخفي بيانات حقيقية عن كل قراءة.
const H = require('./_evharness').boot('default-real-rows');
const D = H.D;
const assert = require('assert');
const dInv = D.db.prepare("SELECT dflt_value v FROM pragma_table_info('invoices') WHERE name='is_test'").get();
const dFx = D.db.prepare("SELECT dflt_value v FROM pragma_table_info('fx_rates') WHERE name='is_test'").get();
assert.strictEqual(String(dInv && dInv.v), '0', 'invoices.is_test افتراضيًا ٠ — الفعلي ' + (dInv && dInv.v));
assert.strictEqual(String(dFx && dFx.v), '0', 'fx_rates.is_test افتراضيًا ٠ — الفعلي ' + (dFx && dFx.v));
// إدخال من غير is_test → الصف ظاهر في قراءة مفلترة (الغلاف بيستخدم نفس فلتر الإنتاج)
D.db.prepare("INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,subtotal,vat_amount,total,status,currency,created_at) VALUES('INV-DR-1','OP-DR','CL-DR','x','2026-12-28',1000,0,1000,'صادرة','جنيه','2026-12-28T00:00:00Z')").run();
const seen = D.db.prepare("SELECT COUNT(*) c FROM invoices WHERE invoice_no='INV-DR-1'").get().c;
assert.strictEqual(seen, 1, 'الفاتورة ظاهرة في قراءة مفلترة — الفعلي ' + seen);
D.db.prepare("INSERT INTO fx_rates(currency, rate_date, rate_to_egp, set_by) VALUES('USD','2026-12-28',50,'tester')").run();
const fx = D.db.prepare("SELECT COUNT(*) c FROM fx_rates WHERE currency='USD'").get().c;
assert.strictEqual(fx, 1, 'سعر العملة ظاهر في قراءة مفلترة — الفعلي ' + fx);
console.log('UJ-DEFAULT-REAL-ROWS PASS ' + JSON.stringify({ invoices_default: String(dInv.v), fx_default: String(dFx.v), invoice_visible: seen, fx_visible: fx }));
H.done(null, { pass: 4 });   // 2026-12-31 (أمر main): إعلان عدد الفحوص — الهارنس بيرفض صفر فحوص
