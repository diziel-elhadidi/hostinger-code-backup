'use strict';
// // CLIENT-ROLE-SWITCH — تبديل الدور النشط: بيغيّر الطرف النشط على الجلسة، والدور اللي مش على الحساب بيترفض
const N = require('./_named')('CLIENT-ROLE-SWITCH');
const H = require('./_evharness').boot('role-switch');
const PARTY = 'CD-ROLE-SWITCH';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 1000000, credit_days: 30 });
const UID = H.user('u_role-switch', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true, map: true }) });
const CK = H.sess(UID);
H.D.bump();
const api = (m, path, body) => H.call(m, '/api/portal' + path, { cookie: CK, body });
const j = (r) => r.json || {};
(async () => {
  H.ins('parties', { code: 'CD-OWN-1', name: 'مالك عربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  H.ins('agents', { code: 'AG-SW1', own_party: 'CD-OWN-1', user_id: UID, name: 'مالك عربية', status: 'نشط' });
  H.D.bump();
  let r = await api('GET', '/role');
  N.ok(r.status === 200, 'قراءة الأدوار ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const roles = j(r).roles || [];
  N.ok(roles.some((x) => x.party === 'CD-OWN-1'), 'دور المالك ظاهر على الحساب', JSON.stringify(roles.map((x) => x.party)));
  N.ok((j(r).active_party || '') === PARTY, 'الدور النشط الافتراضي هو طرف الحساب', String(j(r).active_party));
  r = await api('POST', '/role', { party: 'CD-OWN-1' });
  N.ok(r.status === 200 && (j(r).active_party || '') === 'CD-OWN-1', 'التبديل لدور المالك ⇒ ٢٠٠ والطرف النشط اتغيّر', r.status + ' ' + String(r.body).slice(0, 180));
  const sess = H.db.prepare('SELECT active_party, active_role FROM sessions WHERE token=?').get(CK.split('=')[1]) || {};
  N.ok(String(sess.active_party || '') === 'CD-OWN-1', 'التبديل اتكتب على الجلسة نفسها', JSON.stringify(sess));
  r = await api('POST', '/role', { party: 'CD-NOT-MINE' });
  N.ok(r.status === 403, 'دور مش على الحساب ⇒ ٤٠٣', r.status + ' ' + String(r.body).slice(0, 160));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
