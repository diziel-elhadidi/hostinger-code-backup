'use strict';
// PAY-IDEM — مفتاح تكرار على دفع العميل: منع تسجيل الدفعة مرتين.
const N = require('./_named')('PAY-IDEM');
const H = require('./_evharness').boot('g3a-payidem2');
(async () => {
  H.ins('parties', { code: 'CD-PI', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 100000 });
  H.ins('offers', { code: 'OF-PI', date: '2026-12-01', client: 'CD-PI', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-PI', offer: 'OF-PI', status: 'في الطريق', start_date: '2026-12-02', approval: 'معتمد', c_rate: 20000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: H.D.now() });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('pi_acc', 'accountant'));
  const body = { client: 'CD-PI', operation: 'OP-PI', amount: 5000, cur: 'EGP', paid_at: '2026-12-28T10:00:00Z', status: 'مدفوعة', method: 'كاش' };
  const a = await H.call('POST', '/api/payments', { cookie: ck, body, headers: { 'idempotency-key': 'g3a-pay-1' } });
  N.ok(a.status === 200, 'الدفعة الأولى اتسجلت', a.status + ' ' + a.body.slice(0, 200));
  const b = await H.call('POST', '/api/payments', { cookie: ck, body, headers: { 'idempotency-key': 'g3a-pay-1' } });
  N.ok(b.status === 200 || b.status === 409, 'إعادة نفس المفتاح بترجع رد محدد (منع تكرار) مش دفعة تانية', b.status + ' ' + b.body.slice(0, 160));
  const count = () => { for (const q of ["SELECT COUNT(*) c FROM payments WHERE operation='OP-PI'", 'SELECT COUNT(*) c FROM payments', 'SELECT COUNT(*) c FROM bol_payments']) { try { return H.D.db.prepare(q).get().c; } catch (e) { } } return -1; };
  N.ok(count() === 1, 'الدفعة اتسجلت مرة واحدة بس (مفيش تسجيل مزدوج)', count());
  const c = await H.call('POST', '/api/payments', { cookie: ck, body, headers: { 'idempotency-key': 'g3a-pay-2' } });
  N.ok(c.status === 200, 'مفتاح تاني = دفعة تانية مسموحة', c.status);
  N.ok(count() === 2, 'بعد مفتاح جديد بقى فيه دفعتين', count());
  N.done();
})();
