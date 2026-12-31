'use strict';
// CREDIT-GATE-IS-DOC-NOT-GATE: البوابة لازم تمنع فعلًا، مش توثيق — عميل حده ٥٠٠٠ وطلب آجل بسعر ٦٠٠٠.
// وضع المنع CREDIT_GATE_MODE=block (الافتراضي دلوقتي warn بقرار محمد — مكتوب في TESTS-REPORT.md).
process.env.CREDIT_GATE_MODE = 'block';
const N = require('./_named')('CREDIT-GATE-IS-DOC-NOT-GATE');
const H = require('./_evharness').boot('named-credit');
(async () => {
  H.ins('parties', { code: 'CD-N2', name: 'عميل آجل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 5000, is_test: 0 });
  const ck = H.sess(H.user('named_boss', 'admin'));
  H.D.bump && H.D.bump();
  const body = { date: '2026-12-20', client: 'CD-N2', from_place: 'القاهرة', to_place: 'طنطا', truck_type: 'تريلا', cargo: 'حديد', trucks_needed: 1, tons: 20, price: 6000,
    calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'uninsured', pay_terms: 'آجل بعدد أيام', credit_days: 30, deliver_by: '2027-12-30', weigh_tol: 0.003, status: 'جديد' };
  const r = await H.call('POST', '/api/offers', { cookie: ck, body });
  N.ok(r.status === 400 && /(?:الحد|الجدارة) الائتمانية/.test((r.json && r.json.error) || ''), 'طلب آجل ٦٠٠٠ على حد ٥٠٠٠ بيترفض «الحد الائتماني»', r.status + ' ' + (r.body || '').slice(0, 150));
  const row = H.db.prepare("SELECT COUNT(*) AS n FROM offers WHERE client='CD-N2'").get();
  N.ok(row.n === 0, 'الطلب مااتسجلش في القاعدة', row);
  N.done();
})();
