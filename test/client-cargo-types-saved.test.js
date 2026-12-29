'use strict';
// // CLIENT-CARGO-TYPES-SAVED — أنواع البضاعة المحفوظة: إضافة، إعادة تسمية، حذف
const N = require('./_named')('CLIENT-CARGO-TYPES-SAVED');
const H = require('./_evharness').boot('cargo-types-');
const PARTY = 'CD-CARGO-TYPES-SA';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 1000000, credit_days: 30 });
const UID = H.user('u_cargo-types-', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true, map: true }) });
const CK = H.sess(UID);
H.D.bump();
const api = (m, path, body) => H.call(m, '/api/portal' + path, { cookie: CK, body });
const j = (r) => r.json || {};
(async () => {
  let r = await api('POST', '/cargo-types', { name: 'حديد تسليح' });
  N.ok(r.status === 200 && (j(r).custom || []).includes('حديد تسليح'), 'إضافة نوع بضاعة ⇒ ظهر في المحفوظ', r.status + ' ' + String(r.body).slice(0, 160));
  r = await api('POST', '/cargo-types', { name: 'حديد تسليح' });
  const dup = (j(r).custom || []).filter((x) => x === 'حديد تسليح').length;
  N.ok(dup === 1, 'نفس النوع مايتكررش', String(dup));
  r = await api('POST', '/cargo-types/rename', { from: 'حديد تسليح', to: 'حديد' });
  const cu = j(r).custom || [];
  N.ok(cu.includes('حديد') && !cu.includes('حديد تسليح'), 'إعادة التسمية بدّلت الاسم', JSON.stringify(cu));
  r = await api('POST', '/cargo-types/delete', { name: 'حديد' });
  N.ok(!(j(r).custom || []).includes('حديد'), 'الحذف شال النوع', JSON.stringify(j(r).custom));
  const row = H.db.prepare('SELECT COUNT(*) n FROM client_cargo_types WHERE party_code=?').get(PARTY) || {};
  N.ok(Number(row.n) === 0, 'ومفيش صف باقي في القاعدة', JSON.stringify(row));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
