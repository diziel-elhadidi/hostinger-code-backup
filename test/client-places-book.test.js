'use strict';
// // CLIENT-PLACES-BOOK — دفتر أماكن العميل: إضافة مكان، قراءته من الدفتر، وحذفه
const N = require('./_named')('CLIENT-PLACES-BOOK');
const H = require('./_evharness').boot('places-book');
const PARTY = 'CD-PLACES-BOOK';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 1000000, credit_days: 30 });
const UID = H.user('u_places-book', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true, map: true }) });
const CK = H.sess(UID);
H.D.bump();
const api = (m, path, body) => H.call(m, '/api/portal' + path, { cookie: CK, body });
const j = (r) => r.json || {};
(async () => {
  let r = await api('POST', '/places', { name: 'مخزن المعادي', addr: '٩ شارع ٧٧', lat: 29.96, lng: 31.26 });
  N.ok(r.status === 200 && j(r).ok === true, 'إضافة مكان ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const list = j(r).places || [];
  N.ok(list.some((p) => p.name === 'مخزن المعادي'), 'المكان ظهر في الدفتر اللي رجع من نفس النداء', JSON.stringify(list).slice(0, 200));
  const id = (list.find((p) => p.name === 'مخزن المعادي') || {}).id;
  N.ok(!!id, 'المكان ليه رقم في الدفتر', String(id));
  r = await api('GET', '/places');
  N.ok(r.status === 200 && (j(r).places || []).some((p) => p.name === 'مخزن المعادي'), 'قراءة الدفتر بترجّع المكان المحفوظ', r.status + ' ' + String(r.body).slice(0, 160));
  r = await api('POST', '/places/' + id + '/delete', {});
  N.ok(r.status === 200 && !(j(r).places || []).some((p) => p.name === 'مخزن المعادي'), 'حذف المكان شاله من الدفتر', r.status + ' ' + String(r.body).slice(0, 160));
  const left = H.db.prepare('SELECT COUNT(*) n FROM client_places WHERE party_code=? AND name=?').get(PARTY, 'مخزن المعادي') || {};
  N.ok(Number(left.n) === 0, 'ومفيش صف باقي في القاعدة', JSON.stringify(left));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
