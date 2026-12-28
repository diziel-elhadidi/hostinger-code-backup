// UJ-INVOICE-ISTEST-TEXT — سؤال وكيل التحقق ٢٨ ديسمبر ٣:١٢م:
//   عمود operations.is_test نوعه TEXT (PRAGMA) وبيخزّن '0.0' — والنص ده truthy في JS،
//   فـ`o.is_test ? 1 : 0` كان بيوسم فاتورة نقلة **حقيقية** is_test=1 فتختفي من الشاشات والدفتر.
const H = require('./_evharness').boot('ujv-invoice-istest-text');
const D = H.D, assert = require('assert');
const col = D.db.prepare('PRAGMA table_info("operations")').all().find((r) => r.name === 'is_test');
const colType = col ? String(col.type).toUpperCase() : 'MISSING';
H.ins('parties', { code: 'CL-T1', name: 'عميل نص', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', phone: '+20100001' });
H.ins('offers', { code: 'OF-T1', client: 'CL-T1', client_name: 'عميل نص', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 61500, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
H.ins('operations', { code: 'OP-T1', offer: 'OF-T1', client: 'CL-T1', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: 61500, qty: 1, s_rate: 49500, calc: 'مقطوع', c_vat: 'نعم' });
D.db.prepare('UPDATE operations SET is_test=? WHERE code=?').run(0, 'OP-T1');
const raw = D.db.prepare('SELECT is_test, typeof(is_test) t FROM operations WHERE code=?').get('OP-T1');
assert.strictEqual(raw.t, 'text', 'القيمة مخزّنة نص زي برود — الفعلي ' + raw.t);
assert.strictEqual(raw.is_test, '0.0', "القيمة النصية '0.0' — الفعلي " + JSON.stringify(raw.is_test));
assert.strictEqual(!!raw.is_test, true, "النص '0.0' truthy في JS — ده مصدر العيب");
if (D.bump) D.bump();
require('../invoices').createFromOp({ opCode: 'OP-T1', user: 'tester' });
const inv = D.db.prepare('SELECT invoice_no, is_test, typeof(is_test) t FROM invoices WHERE op_code=?').get('OP-T1');
assert.ok(inv, 'الفاتورة اتعملت');
assert.strictEqual(Number(inv.is_test), 0, 'فاتورة نقلة حقيقية is_test=0 (مش ١) — الفعلي ' + inv.is_test + ' (' + inv.t + ')');
assert.strictEqual(D.isTestVal(inv.is_test), false, 'D.isTestVal على الفاتورة = false');
const vis = D.db.prepare("SELECT COUNT(*) c FROM invoices WHERE op_code=? AND CAST(COALESCE(is_test,0) AS REAL)=0").get('OP-T1');
assert.strictEqual(vis.c, 1, 'الفاتورة ظاهرة في القراءة المفلترة (مش مختفية)');
console.log('UJ-INVOICE-ISTEST-TEXT PASS ' + JSON.stringify({ operations_is_test_type: colType, stored: raw.is_test, stored_type: raw.t, js_truthy: !!raw.is_test, invoice_is_test: Number(inv.is_test), visible: vis.c }));
H.done();
