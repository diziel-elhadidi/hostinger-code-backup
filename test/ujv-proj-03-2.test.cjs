'use strict';
// UJ-PROJ-03-2 — مين بيضيف الموظف: الحساب بيفضل «بانتظار التفعيل» لحد ما الإدارة العليا تفعّله
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PROJ-03-2');
const H = require('./_evharness').boot('ujv-proj032');
(async () => {
  const CL = 'CD-P32';
  H.ins('parties', { code: CL, name: 'شركة تفعيل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  const h = H.D.hashPw('pw-32');
  const id = H.ins('users', { username: 'p32_member', name: 'موظف جديد', role: 'portal', party: CL, salt: h.salt, hash: h.hash, active: 0, must_change: 0, email: 'p32@example.test', perms: JSON.stringify({ member: true, pending: true }) });
  const PT = require('../portal');
  const pending = PT.teamPending();
  N.ok(JSON.stringify(pending).includes('p32_member'), 'العضو الجديد ظاهر في قايمة انتظار التفعيل', JSON.stringify(pending).slice(0, 160));
  const sales = H.user('p32_sales', 'sales');
  const r0 = await H.call('POST', '/api/approvals/team/' + id + '/approve', { cookie: H.sess(sales), body: {} });
  N.ok(r0.status === 403, 'غير الإدارة العليا ممنوع يفعّل', r0.status + ' ' + String(r0.body).slice(0, 120));
  const admin = H.user('p32_admin', 'admin');
  const r1 = await H.call('POST', '/api/approvals/team/' + id + '/approve', { cookie: H.sess(admin), body: {} });
  N.ok(r1.status === 200 && r1.json && r1.json.active === true, 'الإدارة العليا فعّلت الحساب', r1.status + ' ' + String(r1.body).slice(0, 140));
  const u = H.db.prepare('SELECT active, perms FROM users WHERE id=?').get(id);
  N.ok(u.active === 1 && JSON.parse(u.perms).pending === false && JSON.parse(u.perms).decided_by === 'p32_admin', 'الحساب اتفعّل والتفعيل مسجّل باسم اللي فعّله', u);
  const other = H.ins('users', { username: 'p32_owner2', name: 'صاحب حساب', role: 'portal', party: CL, salt: h.salt, hash: h.hash, active: 0, must_change: 0, email: 'p32b@example.test', perms: JSON.stringify({ owner: true }) });
  const r2 = await H.call('POST', '/api/approvals/team/' + other + '/approve', { cookie: H.sess(admin), body: {} });
  N.ok(r2.status === 400, 'حساب مش عضو فريق مبيتفعّلش من مسار الفريق', r2.status);
  H.done();
})();
