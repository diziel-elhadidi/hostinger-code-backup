'use strict';
// // CLIENT-CHEQUE-PAYMENTS — سداد بالشيك: العميل بيسجّل شيك، الإيصال يتعمل pending من غير أي أثر مالي
const N = require('./_named')('CLIENT-CHEQUE-PAYMENTS');
const H = require('./_evharness').boot('cheque-payme');
const PARTY = 'CD-CHEQUE-PAYMENT';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 1000000, credit_days: 30 });
const UID = H.user('u_cheque-payme', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true, map: true }) });
const CK = H.sess(UID);
H.D.bump();
const api = (m, path, body) => H.call(m, '/api/portal' + path, { cookie: CK, body });
const j = (r) => r.json || {};
(async () => {
  let r = await api('POST', '/cheques', { amount: 5000, cheque_no: '123456', bank: 'بنك مصر', cheque_date: '2027-01-15' });
  N.ok(r.status === 200, 'تسجيل شيك ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 200));
  const rec = j(r) || {};
  N.ok(!!rec.receipt_no, 'رجع رقم إيصال', JSON.stringify(rec).slice(0, 200));
  N.ok(String(rec.method) === 'cheque' && String(rec.cheque_no) === '123456', 'الإيصال اتسجل بطريقة «شيك» ورقم الشيك', JSON.stringify(rec).slice(0, 220));
  N.ok(String(rec.status) === 'pending' && !rec.approved_at, 'وحالته pending — مفيش اعتماد ولا أثر مالي', JSON.stringify({ status: rec.status, approved_at: rec.approved_at }));
  N.ok(String(rec.client_id) === PARTY, 'والإيصال على الطرف الصح', String(rec.client_id));
  r = await api('POST', '/cheques', { amount: 5000, bank: 'بنك مصر' });
  N.ok(r.status === 400, 'شيك من غير رقم ⇒ مرفوض', r.status + ' ' + String(r.body).slice(0, 160));
  // الشاشة بتستثني صفوف التيست — بنعلّم الصف كصف حقيقي (زي اللي بيحصل في برود) ونقرا الشاشة تاني
  try { H.db.prepare('UPDATE payment_receipts SET is_test=0 WHERE client_id=?').run(PARTY); } catch (e) { }
  H.D.bump();
  r = await api('GET', '/cheques');
  N.ok(r.status === 200 && JSON.stringify(j(r)).includes('123456'), 'وشاشة الشيكات بترجّعه', r.status + ' ' + String(r.body).slice(0, 200));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
