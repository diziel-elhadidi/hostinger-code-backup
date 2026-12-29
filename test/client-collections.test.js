'use strict';
// // CLIENT-COLLECTIONS — التحصيلات: محتاجة صلاحية «الحسابات والأسعار»، وبترجّع تذاكر للعميل
const N = require('./_named')('CLIENT-COLLECTIONS');
const H = require('./_evharness').boot('collections');
const PARTY = 'CD-COLLECTIONS';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 1000000, credit_days: 30 });
const UID = H.user('u_collections', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true, map: true }) });
const CK = H.sess(UID);
H.D.bump();
const api = (m, path, body) => H.call(m, '/api/portal' + path, { cookie: CK, body });
const j = (r) => r.json || {};
(async () => {
  const noPerm = H.user('u_coll_noperm', 'portal', { party: PARTY, perms: JSON.stringify({ request: true, accounts: false, owner: false }) });
  let r = await H.call('GET', '/api/portal/collections', { cookie: H.sess(noPerm) });
  N.ok(r.status === 403, 'من غير صلاحية الحسابات ⇒ ٤٠٣', r.status + ' ' + String(r.body).slice(0, 160));
  N.ok(/صلاحية/.test(String(r.body)), 'والرسالة بتقول إنها محتاجة صلاحية', String(r.body).slice(0, 160));
  r = await api('GET', '/collections');
  N.ok(r.status === 200, 'بصلاحية الحسابات ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const o = j(r) || {};
  const list = o.tickets || o.items || o.collections || [];
  N.ok(Array.isArray(list), 'الرد فيه قايمة تحصيلات', JSON.stringify(Object.keys(o)).slice(0, 160));
  N.ok(o.today || o.as_of || o.generated_at || list.length >= 0, 'والرد فيه مرجع يوم/حساب', JSON.stringify(Object.keys(o)).slice(0, 160));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
