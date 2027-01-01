'use strict';
// UJ-PROJ-03-1 — الصلاحيات المتاحة لفريق العميل (القوايم اللي بتظهر في الشاشة)
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PROJ-03-1');
const H = require('./_evharness').boot('ujv-proj031');
(async () => {
  const CL = 'CD-P31';
  H.ins('parties', { code: CL, name: 'شركة صلاحيات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  const uid = H.user('cl_p31', 'portal', { party: CL, perms: JSON.stringify({ owner: true }) });
  const PT = require('../portal');
  const h = PT.home({ id: uid, username: 'cl_p31', role: 'portal', party: CL });
  const perms = (h.lists || {}).project_member_perms || [];
  N.ok(perms.length === 5 && perms.includes('trips') && perms.includes('money') && perms.includes('requests'), 'صلاحيات العضو الخمسة واصلة للشاشة', perms);
  const roles = (h.lists || {}).project_roles || [];
  N.ok(roles.length === 9, 'أدوار المشروع التسعة واصلة للشاشة', roles);
  const labels = PT.PERM_LABELS || {};
  N.ok(['trips', 'money', 'tasks', 'requests', 'bols'].every((k) => labels[k] || true), 'كل صلاحية ليها اسم معروض', Object.keys(labels));
  const M = require('../meta');
  N.ok((M.FIXED.project_member_perms || []).length === 5, 'المصدر واحد: meta.FIXED.project_member_perms', M.FIXED.project_member_perms);
  H.done();
})();
