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
  // ٢ يناير ٢٠٢٧ (قرار main): الشاشة مش بتقرا PERM_LABELS (دي خريطة صلاحيات المؤسسة، وpermKeysFor
  // بتستبعد مفاتيح المشروع). الشاشة بترسم PERM_AR[p] || p في public/app.js:13591 (مودال الإسناد)
  // و:13548 (قايمة الأعضاء). التأكيد القديم كان بيقيس الخريطة الغلط — بقى يقيس PERM_AR نفسها.
  const appSrc = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const mAR = appSrc.match(/const PERM_AR = \{([^}]*)\}/);
  const AR = {};
  if (mAR) for (const part of mAR[1].split(',')) { const mm = part.match(/^\s*([a-z_]+)\s*:\s*'([^']*)'\s*$/); if (mm) AR[mm[1]] = mm[2]; }
  N.ok((require('../meta').FIXED.project_member_perms || []).every((k) => AR[k] && AR[k].trim()), 'كل صلاحية ليها اسم معروض بالعربي على الشاشة (PERM_AR)', JSON.stringify(AR));
  const M = require('../meta');
  N.ok((M.FIXED.project_member_perms || []).length === 5, 'المصدر واحد: meta.FIXED.project_member_perms', M.FIXED.project_member_perms);
  H.done();
})();
