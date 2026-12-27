'use strict';
// ============================================================================
// test/easycash-fee-not-a-line.behavior.test.js — EASYCASH-FEE-NOT-A-LINE
//   العيب: رسم مزود إيزي كاش (bol_payments.fee) مكانش بيظهر في كشف العميل خالص
//   ⇒ العميل بيشوف مبلغ محصّل أقل من اللي اتحصّل فعلاً، ومن غير ما يعرف الرسم.
//   الإصلاح `af7c172b`: سطر «رسم مزود EasyKash» بأثر صفر + إجمالي الرسوم في الكشف.
// ============================================================================
const H = require('./_evharness').boot('ekfee');
const D = H.D;
const K = require('../compute');

H.ins('parties', { code: 'C1', type: 'عميل مباشر', name: 'عميل تجريبي', phone: '01001112223', status: 'نشط', approval: 'معتمد', client_class: 'فرد', credit_days: 0 });
H.ins('offers', { code: 'OF-1', client: 'C1', date: '2026-12-01', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'مقبول', state: 'مقبول' });
H.ins('operations', { code: 'OP-1', offer: 'OF-1', client: 'C1', date: '2026-12-02', status: 'تم التسليم', approval: 'معتمد', c_rate: 10000, tons: 1, price: 10000, calc: 'بالوزن (طن)' });
const bolId = H.ins('bols', { bol_no: 'BOL-1', seal_no: 'S-1', verify_code: 'V-1', snapshot: '{}', issued_by: 'admin', op_code: 'OP-1', status: 'مُسلّمة', issued_at: '2026-12-02' });
H.ins('bol_payments', { bol_id: bolId, operation: 'OP-1', amount: 5000, cur: 'EGP', paid_at: '2026-12-03', ref: 'EK-REF-1', status: 'مدفوعة', fee: 50, created_by: 'admin', created_at: '2026-12-03T10:00:00Z' });

const st = K.statement('C1');
H.ok(!!st, 'EASYCASH-FEE: كشف العميل رجع', !!st);
const lines = (st && st.lines) || [];
const feeLines = lines.filter((l) => String(l.kind || '') === 'provider_fee');
H.ok(feeLines.length === 1, 'EASYCASH-FEE: سطر رسم المزود ظاهر في الكشف', lines.map((l) => l.kind).slice(0, 12));
H.ok(!!(feeLines[0] && +feeLines[0].total === 50), 'EASYCASH-FEE: قيمة الرسم ٥٠', feeLines[0] && feeLines[0].total);
H.ok(!!(feeLines[0] && feeLines[0].invoice == null && feeLines[0].payment == null), 'EASYCASH-FEE: السطر بأثر صفر (مش دين ومش تحصيل)', feeLines[0] && { invoice: feeLines[0].invoice, payment: feeLines[0].payment });
H.ok(!!(feeLines[0] && String(feeLines[0].bol_no || '') === 'BOL-1'), 'EASYCASH-FEE: السطر مربوط بالبوليصة', feeLines[0] && feeLines[0].bol_no);
const pf = st && st.provider_fees;
H.ok(!!(pf && +pf.total === 50 && pf.source === 'bol_payments.fee'), 'EASYCASH-FEE: إجمالي الرسوم في الكشف = ٥٠ من bol_payments.fee', pf);

H.done('EASYCASH-FEE-NOT-A-LINE');
