'use strict';
// ============================================================================
// test/barrier-OVERPAYMENT-NOT-SHOWN.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب (OP-2026-130068): العميل دفع ٢٢٬١٤٥ وسعر العميل ٢١٬٥٠٠ — الزيادة ٦٤٥ ج.م
//   كانت بتختفي: `remaining` بيتقفل على صفر، ومفيش أي حقل بيقول إن فيه زيادة.
//   الفحص على الراوت الحقيقي GET /api/portal/dues بحساب العميل.
//   node test/barrier-OVERPAYMENT-NOT-SHOWN.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('overpay');
const T = H.harness('OVERPAYMENT-NOT-SHOWN');

const TOTAL = 21500, PAID = 22145, EXCESS = 645;
B.ins('parties', { code: 'CD-OV', name: 'عميل زيادة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-OV', head_plate: 'ط ب ٧٠٧', type: 'تريلا', status: 'متاحة' });
B.ins('offers', { code: 'OF-OV', date: '2026-12-01', client: 'CD-OV', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', price: TOTAL });
B.ins('operations', { code: 'OP-OV', offer: 'OF-OV', truck: 'TR-OV', status: 'تم التسليم', start_date: '2026-12-02', approval: 'معتمد', receiver_name: 'مخزن', receiver_phone: '01000000003' });
B.ins('bols', { bol_no: 'DZL-OV-1', seal_no: 'S-OV', issued_by: 'tester', op_code: 'OP-OV', version: 1, status: 'valid', issued_at: '2026-12-30', verify_code: 'V-OV', snapshot: JSON.stringify({ route: { from_place: 'القاهرة', to_place: 'أسيوط' }, money: { client_prevat: TOTAL, client_total: TOTAL } }) });
const BOL_ID = B.D.db.prepare("SELECT id FROM bols WHERE bol_no='DZL-OV-1'").get().id;
B.ins('bol_payments', { bol_id: BOL_ID, operation: 'OP-OV', amount: 20000, cur: 'EGP', paid_at: '2026-12-27T10:00:00Z', status: 'مدفوعة', method: 'كاش', created_by: 'tester', created_at: '2026-12-27T10:00:00Z' });
B.ins('bol_payments', { bol_id: BOL_ID, operation: 'OP-OV', amount: PAID - 20000, cur: 'EGP', paid_at: '2026-12-28T10:00:00Z', status: 'مدفوعة', method: 'كاش', created_by: 'tester', created_at: '2026-12-27T10:00:00Z' });

const CK = 'csid=' + B.sess(B.user('ov_client', 'portal', { party: 'CD-OV' }));

(async () => {
  const r = await B.call('GET', '/api/portal/dues', { cookie: CK });
  T.ok(r.status === 200, '١ · العميل بيقرا مستحقاته (200)', r.status + ' ' + String(r.body).slice(0, 160));
  const j = r.json || {};
  const d = (j.dues || [])[0] || {};
  T.ok(Number(d.total) === TOTAL, '١ · الإجمالي = ٢١٬٥٠٠', d.total);
  T.ok(Number(d.paid) === PAID, '١ · المدفوع = ٢٢٬١٤٥', d.paid);
  T.ok(Number(d.remaining) === 0, '١ · المتبقي = صفر (مفيش مستحق)', d.remaining);
  T.ok(Number(d.excess) === EXCESS, '٢ · **الزيادة ظاهرة**: ٦٤٥ ج.م (كانت بتختفي)', d.excess);
  T.ok(d.overpaid === true, '٢ · وعلم «فيه زيادة» مرفوع', d.overpaid);
  // (٣) بوليصة مدفوعة بالظبط: مفيش زيادة
  {
    B.ins('operations', { code: 'OP-OV2', offer: 'OF-OV', truck: 'TR-OV', status: 'تم التسليم', start_date: '2026-12-03', approval: 'معتمد', receiver_name: 'مخزن', receiver_phone: '01000000003' });
    B.ins('bols', { bol_no: 'DZL-OV-2', seal_no: 'S-OV2', issued_by: 'tester', op_code: 'OP-OV2', version: 1, status: 'valid', issued_at: '2026-12-30', verify_code: 'V-OV2', snapshot: JSON.stringify({ route: {}, money: { client_prevat: 1000, client_total: 1000 } }) });
    const r2 = await B.call('GET', '/api/portal/dues', { cookie: CK });
    const d2 = (r2.json || {}).dues || [];
    const exact = d2.find((x) => Number(x.total) === 1000) || {};
    T.ok(Number(exact.excess) === 0 && exact.overpaid === false, '٣ · بوليصة بلا زيادة: excess = 0 و overpaid = false', { excess: exact.excess, overpaid: exact.overpaid });
  }
  // (٤) الشاشة بتعرض الزيادة فعلًا (مش الـAPI بس)
  {
    const fs = require('node:fs'), path = require('node:path');
    const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    T.ok(/x\.excess/.test(SRC), '٤ · شاشة مستحقات العميل بتقرا x.excess', '');
    T.ok(/زيادة مسجلة/.test(SRC), '٤ · وبتقول للعميل «فيه زيادة مسجلة» بدل ما تخبيها', '');
  }
  T.done();
})();
