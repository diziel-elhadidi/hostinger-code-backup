'use strict';
// // CLIENT-SOCIAL-LINKS — روابط التواصل على حساب العميل: بتنحفظ على الطرف، واللينك الغلط بيترفض
const N = require('./_named')('CLIENT-SOCIAL-LINKS');
const H = require('./_evharness').boot('social-links');
const PARTY = 'CD-SOCIAL-LINKS';
H.ins('parties', { code: PARTY, name: 'شركة الاختبار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 1000000, credit_days: 30 });
const UID = H.user('u_social-links', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true, map: true }) });
const CK = H.sess(UID);
H.D.bump();
const api = (m, path, body) => H.call(m, '/api/portal' + path, { cookie: CK, body });
const j = (r) => r.json || {};
(async () => {
  let r = await api('POST', '/social', { facebook: 'https://facebook.com/diziel', instagram: '', linkedin: '', whatsapp: '' });
  N.ok(r.status === 200 && (j(r).social || {}).facebook === 'https://facebook.com/diziel', 'حفظ لينك فيسبوك ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const row = H.db.prepare('SELECT social FROM parties WHERE code=?').get(PARTY) || {};
  const saved = (() => { try { return JSON.parse(row.social || '{}'); } catch (e) { return {}; } })();
  N.ok(saved.facebook === 'https://facebook.com/diziel', 'اللينك اتكتب على صف الطرف', JSON.stringify(saved));
  r = await api('POST', '/social', { facebook: 'facebook.com/diziel' });
  N.ok(r.status === 400, 'لينك من غير http ⇒ مرفوض', r.status + ' ' + String(r.body).slice(0, 140));
  r = await api('GET', '/social-checks');
  N.ok(r.status === 200, 'حالة توثيق صفحات التواصل بتُقرأ ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
