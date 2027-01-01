'use strict';
// UJ-PROJ-04 — ربط الموظف بمشروع معين: الصف بيقفل شغله على المشروع ده
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PROJ-04');
const H = require('./_evharness').boot('ujv-proj04');
(async () => {
  const CL = 'CD-P4';
  H.ins('parties', { code: CL, name: 'شركة مشاريع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('projects', { code: 'PJ-4A', name: 'مشروع أ', client: CL, status: 'نشط' });
  H.ins('projects', { code: 'PJ-4B', name: 'مشروع ب', client: CL, status: 'نشط' });
  const mkOffer = (code, proj) => H.ins('offers', { code, client: CL, client_name: 'شركة مشاريع', status: 'مرسل للعميل', market: 'نعم', approval: 'معتمد', project: proj, date: '2026-12-22', from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, price: 5000, trucks_needed: 1, pay_terms: 'cash', quote_commission: 0, is_test: 0 });
  mkOffer('OF-4A', 'PJ-4A'); mkOffer('OF-4B', 'PJ-4B');
  const PT = require('../portal');
  const id = H.user('p4_member', 'portal', { party: CL, perms: JSON.stringify({ member: true, requests: true }) });
  H.ins('project_members', { project: 'PJ-4A', username: 'p4_member', role: 'مدير مشروع', perms: 'requests', active: 'نعم' });
  const h = PT.home({ id, username: 'p4_member', role: 'portal', party: CL, perms: JSON.stringify({ member: true, requests: true }) });
  const codes = (h.requests || []).map((x) => x.code);
  N.ok(codes.includes('OF-4A'), 'طلب مشروعه ظاهر', codes);
  N.ok(!codes.includes('OF-4B'), 'طلب مشروع تاني مش ظاهر', codes);
  N.ok(JSON.stringify(h.summary || {}).includes('projects_open') || h.summary, 'الملخص شغال', Object.keys(h.summary || {}));
  H.ins('project_members', { project: 'PJ-4B', username: 'p4_member', role: 'مدير مشروع', perms: 'requests', active: 'لا' });
  if (H.D.bump) H.D.bump();
  const h2 = PT.home({ id, username: 'p4_member', role: 'portal', party: CL, perms: JSON.stringify({ member: true, requests: true }) });
  N.ok(!(h2.requests || []).map((x) => x.code).includes('OF-4B'), 'صف غير مفعّل مبيوسّعش النطاق', (h2.requests || []).map((x) => x.code));
  const free = H.user('p4_free', 'portal', { party: CL, perms: JSON.stringify({ owner: true, requests: true }) });
  const h3 = PT.home({ id: free, username: 'p4_free', role: 'portal', party: CL, perms: JSON.stringify({ owner: true, requests: true }) });
  N.ok((h3.requests || []).map((x) => x.code).includes('OF-4B'), 'من غير صفوف مشاريع بيشوف كل مشاريع الطرف', (h3.requests || []).map((x) => x.code));
  H.done();
})();
