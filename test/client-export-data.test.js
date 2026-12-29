'use strict';
// // CLIENT-EXPORT-DATA — «تصدير بياناتي»: ملف JSON فيه بيانات الطرف وطلباته ومستنداته، وبيتسجل في التدقيق
const N = require('./_named')('CLIENT-EXPORT-DATA');
const H = require('./_evharness').boot('export-data');
const PARTY = 'CD-EXPORT-DATA';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 1000000, credit_days: 30 });
const UID = H.user('u_export-data', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true, map: true }) });
const CK = H.sess(UID);
H.D.bump();
const api = (m, path, body) => H.call(m, '/api/portal' + path, { cookie: CK, body });
const j = (r) => r.json || {};
(async () => {
  const r = await api('GET', '/export');
  N.ok(r.status === 200, 'تصدير البيانات ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  const cd = String((r.headers || {})['content-disposition'] || (r.headers || {})['Content-Disposition'] || '');
  N.ok(/attachment/i.test(cd), 'الرد ملف للتنزيل (Content-Disposition)', cd);
  const out = j(r) || {};
  N.ok((out.party || {}).code === PARTY, 'الملف فيه كود الطرف الصح', JSON.stringify(out.party || {}).slice(0, 140));
  N.ok(Array.isArray(out.requests) && Array.isArray(out.documents), 'وفيه قايمتين: الطلبات والمستندات', JSON.stringify(Object.keys(out)));
  N.ok(!!out.account && !!out.exported_at, 'وفيه بيانات الحساب ووقت التصدير', JSON.stringify(out.account || {}).slice(0, 140));
  const au = H.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='portal_export'").get() || {};
  N.ok(Number(au.n) >= 1, 'التصدير اتسجل في التدقيق', JSON.stringify(au));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
