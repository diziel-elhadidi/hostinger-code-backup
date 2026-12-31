// UJ-CHEQUE-AT-COLLECTION — قرار محمد ٢٨ ديسمبر ١٢:٥٦ (بند ٥): «الشيك يقفل المستحق عند التحصيل، مش عند التسجيل».
// الشيك المسجّل من غير تحصيل: المستحق بيفضل مفتوح · بعد التحصيل: بيقفل · الكاش بيقفل عند التسجيل زي ما هو.
// ٣١ ديسمبر ٢٠٢٦ (٢٥٨٤/٢٥٨٥): كل تأكيد بيمر على H.ok — العدّاد كان بيطلع «نجح ٠ · فشل ٠» لأن التيست كان بيستخدم assert مباشرة.
const H = require('./_evharness').boot('ujv-cheque-at-collection');
const ok = (a, b, msg) => H.ok(String(a) === String(b), msg);   // ٢٥٨٤/٢٥٨٥: كل تأكيد بيمر على عدّاد الهارنس
const D = H.D, IV = require('../invoices'), assert = require('assert');
const PRICE = 61500, SUPPLIER = 49500;
D.setSetting('insurance_premium', 'off'); D.bump();
H.ins('parties', { code: 'CL-Q', name: 'عميل شيك', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', is_test: 0 });
H.ins('offers', { code: 'OF-Q', client: 'CL-Q', client_name: 'عميل', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: PRICE, trucks_needed: 1, pay_terms: 'كاش', currency: 'جنيه', is_test: 0 });
H.ins('operations', { code: 'OP-Q', offer: 'OF-Q', client: 'CL-Q', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: PRICE, qty: 1, s_rate: SUPPLIER, calc: 'مقطوع', c_vat: 'نعم', c_cur: 'جنيه', start_date: '2026-12-20', is_test: 0 });
D.bump();
IV.createFromOp({ opCode: 'OP-Q', user: 'tester' });
const inv = D.db.prepare("SELECT invoice_no, total FROM invoices WHERE op_code='OP-Q'").get();
const total = Number(inv.total);
ok(total, 72213.30, 'إجمالي الفاتورة ٧٢٢١٣٫٣٠ — الفعلي ' + total);
// ١) شيك مسجّل: المستحق لسه مفتوح بالكامل
const chq = D.db.prepare("INSERT INTO invoice_payments(invoice_no,at,amount,currency,method,received_by) VALUES(?,?,?,?,?,?)").run(inv.invoice_no, '2026-12-21', total, 'جنيه', 'شيك', 'tester');
D.bump();
ok(IV.paidOf(inv.invoice_no), 0, 'شيك اتسجل وماتحصّلش ⇒ مدفوع ٠ — الفعلي ' + IV.paidOf(inv.invoice_no));
ok(IV.outstandingOf({ invoice_no: inv.invoice_no, total }), total, 'المستحق لسه كامل — الفعلي ' + IV.outstandingOf({ invoice_no: inv.invoice_no, total }));
// ٢) تحصيل الشيك: المستحق بيقفل
const r = IV.collectCheque(chq.lastInsertRowid, '2026-12-25', 'tester');
ok(r.ok, true, 'التحصيل نجح');
D.bump();
ok(IV.paidOf(inv.invoice_no), total, 'بعد التحصيل: مدفوع = إجمالي الفاتورة — الفعلي ' + IV.paidOf(inv.invoice_no));
ok(IV.outstandingOf({ invoice_no: inv.invoice_no, total }), 0, 'المستحق صفر بعد التحصيل')
// ٣) الكاش بيقفل عند التسجيل (مفيش تغيير في سلوكه)
const inv2 = (() => { H.ins('operations', { code: 'OP-Q2', offer: 'OF-Q', client: 'CL-Q', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: PRICE, qty: 1, s_rate: SUPPLIER, calc: 'مقطوع', c_vat: 'نعم', c_cur: 'جنيه', start_date: '2026-12-20', is_test: 0 }); D.bump(); IV.createFromOp({ opCode: 'OP-Q2', user: 'tester' }); return D.db.prepare("SELECT invoice_no,total FROM invoices WHERE op_code='OP-Q2'").get(); })();
D.db.prepare("INSERT INTO invoice_payments(invoice_no,at,amount,currency,method,received_by) VALUES(?,?,?,?,?,?)").run(inv2.invoice_no, '2026-12-21', Number(inv2.total), 'جنيه', 'كاش', 'tester');
D.bump();
ok(IV.paidOf(inv2.invoice_no), Number(inv2.total), 'الكاش بيقفل عند التسجيل — الفعلي ' + IV.paidOf(inv2.invoice_no));
console.log('UJ-CHEQUE-AT-COLLECTION PASS ' + JSON.stringify({ total, cheque_before_collect: 0, cheque_after_collect: IV.paidOf(inv.invoice_no), cash_at_record: IV.paidOf(inv2.invoice_no) }));
H.done();
