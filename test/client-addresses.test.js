'use strict';
// // CLIENT-ADDRESSES — العناوين المحفوظة: إضافة، عنوان افتراضي واحد بس، وحذف
const N = require('./_named')('CLIENT-ADDRESSES');
const H = require('./_evharness').boot('addresses');
const PARTY = 'CD-ADDRESSES';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 1000000, credit_days: 30 });
const UID = H.user('u_addresses', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true, map: true }) });
const CK = H.sess(UID);
H.D.bump();
const api = (m, path, body) => H.call(m, '/api/portal' + path, { cookie: CK, body });
const j = (r) => r.json || {};
(async () => {
  let r = await api('POST', '/addresses', { line: '١٢ شارع التحرير', city: 'القاهرة', label: 'المكتب' });
  N.ok(r.status === 200 && (j(r).addresses || []).some((a) => a.line === '١٢ شارع التحرير'), 'إضافة عنوان ⇒ ٢٠٠ وظهر في القايمة', r.status + ' ' + String(r.body).slice(0, 160));
  r = await api('POST', '/addresses', { line: '٥ شارع الجيش', city: 'الإسكندرية', is_default: true });
  N.ok(r.status === 200, 'عنوان تاني كافتراضي ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const addrs = j(r).addresses || [];
  N.ok(addrs.filter((a) => a.is_default).length === 1, 'عنوان افتراضي واحد بس', JSON.stringify(addrs.map((a) => [a.line, a.is_default])));
  const id = (addrs.find((a) => a.line === '١٢ شارع التحرير') || {}).id;
  r = await api('POST', '/addresses/' + id + '/delete', {});
  N.ok(r.status === 200 && !(j(r).addresses || []).some((a) => a.line === '١٢ شارع التحرير'), 'حذف العنوان شاله', r.status + ' ' + String(r.body).slice(0, 160));
  r = await api('POST', '/addresses', { city: 'القاهرة' });
  N.ok(r.status === 400, 'عنوان من غير نص ⇒ مرفوض', r.status + ' ' + String(r.body).slice(0, 120));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
