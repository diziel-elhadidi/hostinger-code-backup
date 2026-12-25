'use strict';
// INVOICE-NOT-IN-LEDGER — فاتورة صادرة لنقلة لسه مستنية موافقة لازم تتقيد في الدفتر. إصلاح 7bea46e6.
const N = require('./_named')('INVOICE-NOT-IN-LEDGER');
const H = require('./_evharness').boot('invledger');
const c = (x) => N.codeOf(x);
require('../invoices');
const cl = c(H.D.insert('parties', { name: 'عميل', type: 'عميل مباشر', status: 'نشط' }, 'test'));
const offer = c(H.D.insert('offers', { client: cl, from_place: 'القاهرة', to_place: 'طنطا', status: 'تم الاتفاق', date: '2026-12-20', tons: 10, qty_plan: 10 }, 'test'));
const op = c(H.D.insert('operations', { offer, client: cl, status: 'جاري التنفيذ', start_date: '2026-12-20', c_rate: 100, tons: 10, c_cur: 'جنيه' }, 'test'));
H.db.prepare("UPDATE operations SET approval='بانتظار الاعتماد' WHERE code=?").run(op); H.D.bump();
H.ins('invoices', { invoice_no: 'INV-NL-1', op_code: op, party_code: cl, party_name: 'عميل', issue_date: '2026-12-20', subtotal: 1000, vat_amount: 0, total: 1000, status: 'صادرة', currency: 'جنيه', created_at: '2026-12-20T00:00:00Z' });
const due = require('../compute').computeAll().maps.ops.get(op)._due;
N.ok(!due, 'تمهيد: النقلة فعلًا لسه مش مستحقة (بانتظار الموافقة)', String(due));
const all = require('../journal').build({ showTest: true });
const entries = (Array.isArray(all) ? all : all.entries).filter((e) => e.ref === op && (e.lines || []).some((l) => Math.abs((l.debit || 0) - 1000) < 0.01));
N.ok(entries.length >= 1, 'قيد فاتورة العميل (١٠٠٠) موجود في الدفتر', 'قيود=' + entries.length);
N.done();
