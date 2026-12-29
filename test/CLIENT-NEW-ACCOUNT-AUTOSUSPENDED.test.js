'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-NEW-ACCOUNT-AUTOSUSPENDED:
// أخطر عائق في مسار العميل: الحساب الجديد يتعمل، وبعد كود الإيميل يطلع «الحساب موقوف» والدخول يترفض.
// المطلوب: الحساب الجديد بيدخل على طول — مفيش «موقوف» على حساب اتسجل دلوقتي.
const path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('CLIENT-NEW-ACCOUNT-AUTOSUSPENDED');
const H = require('./_evharness').boot('newacct');
(async () => {
  const phone = '01001119601';
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل جديد', phone, password: 'secret123', client_class: 'شركة', accept_terms: true } });
  N.ok(r.status === 200, '١) التسجيل بينجح', r.status + ' ' + String(r.body).slice(0, 160));
  const u = H.db.prepare('SELECT id,username,role,active,party FROM users WHERE phone=?').get(phone) || {};
  N.ok(Number(u.active) === 1, '٢) الحساب نشط (active=1) من أول لحظة', String(u.active));
  N.ok(u.role === 'portal', '٣) الدور portal — مش applicant معلّق', String(u.role));
  N.ok(!!u.party, '٤) الحساب اتربط بطرف على طول', String(u.party));
  const p = u.party ? (H.D.withTest(() => H.db.prepare('SELECT code,status,approval FROM parties WHERE code=?').get(u.party)) || null) : null;   // parties مقروءة في وضع التيست
  N.ok(!!p, '٥) صف الطرف موجود', JSON.stringify(p || {}));
  N.ok(p && String(p.status) === 'نشط', '٦) الطرف حالته «نشط» — مش موقوف', String(p && p.status));
  const PT = require(path.join(ROOT, 'portal')), OB = require(path.join(ROOT, 'onboard'));
  const urow = H.db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
  const why = urow ? (PT.loginBlockReason(urow) || OB.loginBlockReason(urow)) : 'no row';
  N.ok(!why, '٧) مفيش أي سبب يمنع الدخول (لا «موقوف» ولا «بانتظار المراجعة»)', String(why || ''));
  const lg = await H.call('POST', '/api/login', { body: { username: phone, password: 'secret123' } });
  N.ok(!/موقوف/.test(String(lg.body || '')), '٨) رد الدخول مش فيه «الحساب موقوف»', lg.status + ' ' + String(lg.body).slice(0, 140));
  N.ok(lg.status !== 403, '٩) الدخول مش مرفوض (403)', lg.status);
  N.done();
})();
