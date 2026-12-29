'use strict';
// // CLIENT-PAY-METHODS-SAVED — طرق الدفع المحفوظة: إضافة، رفض النوع الغلط، حذف
const N = require('./_named')('CLIENT-PAY-METHODS-SAVED');
const H = require('./_evharness').boot('pay-methods-');
const PARTY = 'CD-PAY-METHODS-SA';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 1000000, credit_days: 30 });
const UID = H.user('u_pay-methods-', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true, map: true }) });
const CK = H.sess(UID);
H.D.bump();
const api = (m, path, body) => H.call(m, '/api/portal' + path, { cookie: CK, body });
const j = (r) => r.json || {};
(async () => {
  let r = await api('POST', '/pay-methods', { kind: 'تحويل بنكي', label: 'بنك مصر', details: 'حساب ١٢٣' });
  N.ok(r.status === 200 && (j(r).methods || []).some((m) => m.kind === 'تحويل بنكي'), 'حفظ طريقة دفع ⇒ ٢٠٠ وظهرت', r.status + ' ' + String(r.body).slice(0, 160));
  const ms = j(r).methods || [];
  const id = (ms.find((m) => m.kind === 'تحويل بنكي') || {}).id;
  r = await api('POST', '/pay-methods', { kind: 'كريبتو' });
  N.ok(r.status === 400, 'نوع دفع مش في القايمة ⇒ مرفوض', r.status + ' ' + String(r.body).slice(0, 140));
  r = await api('POST', '/pay-methods/' + id + '/delete', {});
  N.ok(r.status === 200 && !(j(r).methods || []).some((m) => m.kind === 'تحويل بنكي'), 'الحذف شال الطريقة', r.status + ' ' + String(r.body).slice(0, 160));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
