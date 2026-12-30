'use strict';
// UJ-PLAN-ROUTER-ROUTES — مسارات الخطة موصولة في بوابة العميل (/api/portal/plans)
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-ROUTER-ROUTES');
const H = require('./_evharness').boot('ujv-planrouter');
const PLAN = { from_place: 'العاشر من رمضان', to_place: 'الإسكندرية', tons: 20, truck_type: 'تريلا ستارة', cargo_type: 'جاف' };
(async () => {
  H.ins('parties', { code: 'CD-PR', name: 'عميل خطط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد', national_id: '29001011234551' });
  const uid = H.user('cl_pr', 'portal', { party: 'CD-PR', perms: JSON.stringify({ owner: true, request: true }) });
  const ck = H.sess(uid);
  let r = await H.call('GET', '/api/portal/plans', { cookie: ck });
  N.ok(r.status === 200 && r.json && Array.isArray(r.json.plans), 'GET /api/portal/plans بيرد بقايمة', r.status + ' ' + String(r.body).slice(0, 120));
  N.ok(r.json && r.json.lists && r.json.lists.frequency && r.json.lists.frequency.length === 4, 'القوايم (٤ تكرارات) واصلة للشاشة', r.json && r.json.lists && r.json.lists.frequency);
  const H2 = (b) => ({ 'content-length': String(Buffer.byteLength(JSON.stringify(b))) });
  const p = await H.call('POST', '/api/portal/plans', { cookie: ck, body: PLAN, headers: H2(PLAN) });
  N.ok(p.status === 200 && p.json && p.json.id > 0, 'POST بينشئ خطة', p.status + ' ' + String(p.body).slice(0, 140));
  const id = p.json && p.json.id;
  const g = await H.call('GET', '/api/portal/plans/' + id, { cookie: ck });
  N.ok(g.status === 200 && g.json && g.json.id === id, 'GET بخطة واحدة', g.status);
  const s = await H.call('POST', '/api/portal/plans/' + id + '/share', { cookie: ck, body: {}, headers: H2({}) });
  N.ok(s.status === 200 && s.json && /plan\.html/.test(String(s.json.url || '')), 'راوت المشاركة موصول', s.status + ' ' + String(s.body).slice(0, 120));
  const anon = await H.call('GET', '/api/portal/plans', {});
  N.ok(anon.status === 401 || anon.status === 403, 'مجهول ممنوع', anon.status);
  const sup = H.user('sp_pr', 'portal', { party: 'SP-PR', perms: JSON.stringify({ owner: true }) });
  H.ins('parties', { code: 'SP-PR', name: 'مورد', type: 'مورد', status: 'نشط', approval: 'معتمد' });
  const rs = await H.call('GET', '/api/portal/plans', { cookie: H.sess(sup) });
  N.ok(rs.status === 403 || rs.status === 409 || rs.status === 400, 'المورد ممنوع من مسارات الخطط', rs.status);
  H.done();
})();
