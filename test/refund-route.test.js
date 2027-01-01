'use strict';
// test/refund-route.test.js — مسار اعتماد الاسترداد على HTTP (UJ-DEP-30)
// قرار main ٢٨ ديسمبر ٢٠٢٦ ٦:١٨م: POST /api/optruck/<code>/refund
//   بوابات: تصريح مالي (finpermit — payments) + كلمة مرور الحساب (step-up) + فصل مهام + مفيش استرداد مرتين.
//   المعتمد: المحاسب أو الإدارة.
const H = require('./_evharness').boot('refundroute');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + ' — ' + JSON.stringify(x || '')); } else console.log('✓ ' + l); };

H.ins('parties', { code: 'CL-RR', name: 'عميل استرداد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد', national_id: '29001011234527', is_test: 0 });
const mkOp = (code, fee, status) => {
  H.ins('offers', { code: 'OF-' + code, client: 'CL-RR', status: 'منفذ', date: '2026-12-20', is_test: 0 });
  H.ins('operations', { code, offer: 'OF-' + code, status, cancel_fee: fee, start_date: '2026-12-20', c_cur: 'جنيه', is_test: 0 });
  H.ins('deposit_receipts', { code: 'DR-' + code, ledger_code: 'L-' + code, party: 'CL-RR', received_at: '2026-12-21', amount: 10000, currency: 'جنيه', operation: code, status: 'مسدد', is_test: 0 });
};
mkOp('OP-R1', 2000, 'جاري التنفيذ');   // اتحركت + غرامة ٢٠٠٠ ⇒ استرداد ٨٠٠٠
mkOp('OP-R2', 2000, 'جاري التنفيذ');   // للاختبارات المرفوضة
mkOp('OP-R3', 2000, 'جاري التنفيذ');

// حساب محاسب بتصريح مالي + totp
const accId = H.user('rr-acc', 'accountant', { totp_enabled: 1 });
try { H.ins('fin_permits', { username: 'rr-acc', capability: 'all', active: 1, granted_by: 'adm', granted_at: '2026-12-28', reason: 'تيست' }); } catch (e) { console.log('WARN fin_permits ' + e.message); }
const cAcc = H.sess(accId);
// حساب من غير تصريح مالي
const noId = H.user('rr-no', 'accountant', { totp_enabled: 1 });
const cNo = H.sess(noId);
delete process.env.DIZIEL_TEST_FAST_LOGIN;   // الهارنس بيحطه — guardMoney بيقفل الاعتماد المالي لو موجود

const post = (code, body, cookie) => H.call('POST', '/api/optruck/' + code + '/refund', { cookie, body });

(async () => {
  // (١) من غير تصريح مالي ⇒ ٤٠٣
  const r1 = await post('OP-R2', { account_password: 'pw-rr-no' }, cNo);
  ok(r1.status === 403, '(١) من غير تصريح مالي ⇒ ٤٠٣', { status: r1.status, body: String(r1.body || '').slice(0, 160) });

  // (٢) من غير كلمة مرور (step-up) ⇒ ٤٠٣
  const r2 = await post('OP-R2', {}, cAcc);
  ok(r2.status === 403 || r2.status === 400, '(٢) من غير كلمة مرور ⇒ مرفوض', { status: r2.status, body: String(r2.body || '').slice(0, 160) });
  ok(String(r2.body || '').indexOf('كلمة مرور') >= 0, '(٢) الرسالة بتطلب كلمة المرور', String(r2.body || '').slice(0, 160));

  // (٣) استرداد أكبر من المدفوع ⇒ ٤٠٠
  const r3 = await post('OP-R2', { account_password: 'pw-rr-acc', amount: 50000 }, cAcc);
  ok(r3.status === 400 && String(r3.body || '').indexOf('أكبر من المدفوع') >= 0, '(٣) استرداد أكبر من المدفوع ⇒ ٤٠٠', { status: r3.status, body: String(r3.body || '').slice(0, 180) });

  // (٤) المسار الصح ⇒ ٢٠٠ + صف client_credits
  const r4 = await post('OP-R1', { account_password: 'pw-rr-acc' }, cAcc);
  ok(r4.status === 200, '(٤) استرداد سليم ⇒ ٢٠٠', { status: r4.status, body: String(r4.body || '').slice(0, 180) });
  const cc = D.db.prepare("SELECT amount FROM client_credits WHERE ref='REFUND-OP-R1'").get();
  ok(cc && Math.abs(+cc.amount - 8000) < 0.01, '(٤) الصف اتكتب بـ٨٬٠٠٠ (١٠٬٠٠٠ − غرامة ٢٬٠٠٠)', cc);

  // (٥) استرداد مرتين ⇒ ٤٠٠
  const r5 = await post('OP-R1', { account_password: 'pw-rr-acc' }, cAcc);
  ok(r5.status === 400 && String(r5.body || '').indexOf('بالفعل') >= 0, '(٥) استرداد مرتين ⇒ ٤٠٠', { status: r5.status, body: String(r5.body || '').slice(0, 180) });

  // (٦) فصل مهام: اللي حدد الرسوم مايعتمدش
  D.db.prepare("UPDATE operations SET cancel_fee_by='rr-acc' WHERE code='OP-R3'").run();
  const r6 = await post('OP-R3', { account_password: 'pw-rr-acc' }, cAcc);
  ok(r6.status === 403, '(٦) اللي حدد الرسوم مايعتمدش الاسترداد ⇒ ٤٠٣', { status: r6.status, body: String(r6.body || '').slice(0, 180) });

  console.log('\n' + (fails ? '✗ فشل ' + fails : 'REFUND-ROUTE: كل الفحوص نجحت'));
  H.done(null, { pass: 8 - fails });
  process.exit(fails ? 1 : 0);
})();
