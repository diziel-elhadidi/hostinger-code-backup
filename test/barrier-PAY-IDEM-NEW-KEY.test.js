'use strict';
// ============================================================================
// test/barrier-PAY-IDEM-NEW-KEY.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: حارس «الدفعة مسجلة بالفعل» في payments.js كان بيمسك (نفس النقلة + المبلغ + العملة
//   + الوقت + المرجع) **بغض النظر عن مفتاح منع التكرار**. النتيجة: عميل بيدفع قسطين بنفس
//   المبلغ في نفس اللحظة كان بياخد ٤٠٩ ومش قادر يدفع خالص.
//   الفحص سلوكي على الراوت الحقيقي POST /api/payments:
//     (١) نفس المفتاح مرتين ⇒ دفعة واحدة (منع التكرار شغال)
//     (٢) مفتاح جديد بنفس البيانات ⇒ دفعة تانية مسموحة (العميل مش متقفل)
//     (٣) **من غير مفتاح** نفس البيانات ⇒ لسه مرفوضة (الحماية القديمة ما اتضعفتش)
//   node test/barrier-PAY-IDEM-NEW-KEY.test.js
// ============================================================================
const H = require('./_evharness').boot('pay-idem-newkey');
const T = require('./_barrier').harness('PAY-IDEM-NEW-KEY');

H.ins('parties', { code: 'CD-K', name: 'عميل مفتاح', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 100000 });
H.ins('offers', { code: 'OF-K', date: '2026-12-01', client: 'CD-K', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد' });
H.ins('operations', { code: 'OP-K', offer: 'OF-K', status: 'في الطريق', start_date: '2026-12-02', approval: 'معتمد', c_rate: 20000, calc: 'بالنقلة' });
try { H.D.bump && H.D.bump(); } catch (e) { }

const body = { client: 'CD-K', operation: 'OP-K', amount: 5000, cur: 'EGP', paid_at: '2026-12-28T10:00:00Z', status: 'مدفوعة', method: 'كاش' };
const count = () => { for (const q of ["SELECT COUNT(*) c FROM bol_payments WHERE operation='OP-K'", 'SELECT COUNT(*) c FROM bol_payments']) { try { const r = H.D.db.prepare(q).get(); if (r) return r.c; } catch (e) { } } return -1; };

(async () => {
  const ck = H.sess(H.user('pay_acc', 'accountant'));
  const a = await H.call('POST', '/api/payments', { cookie: ck, body, headers: { 'idempotency-key': 'k-one' } });
  T.ok(a.status === 200, '١ · الدفعة الأولى اتسجلت', a.status + ' ' + String(a.body).slice(0, 120));
  T.ok(count() === 1, '١ · صف واحد في القاعدة', count());

  const b = await H.call('POST', '/api/payments', { cookie: ck, body, headers: { 'idempotency-key': 'k-one' } });
  T.ok(b.status === 409 || b.status === 200, '١ · نفس المفتاح: رد محدد مش دفعة تانية', b.status);
  T.ok(count() === 1, '١ · ولسه صف واحد (منع التكرار على نفس المفتاح شغال)', count());

  const c = await H.call('POST', '/api/payments', { cookie: ck, body, headers: { 'idempotency-key': 'k-two' } });
  T.ok(c.status === 200, '٢ · مفتاح جديد بنفس البيانات: الدفعة التانية مسموحة (كانت ٤٠٩)', c.status + ' ' + String(c.body).slice(0, 160));
  T.ok(count() === 2, '٢ · وبقى فيه دفعتين فعلًا', count());

  const d = await H.call('POST', '/api/payments', { cookie: ck, body });
  T.ok(d.status === 409, '٣ · من غير مفتاح: نفس الدفعة لسه مرفوضة (الحماية القديمة ما اتضعفتش)', d.status + ' ' + String(d.body).slice(0, 160));
  T.ok(count() === 2, '٣ · ومفيش صف تالت', count());
  T.done();
})();
