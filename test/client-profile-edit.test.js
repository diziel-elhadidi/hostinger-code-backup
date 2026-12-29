"use strict";
// CLIENT-PROFILE-EDIT — العميل يعدّل بياناته
//   الاسم/الموبايل/الإيميل بيتحفظوا · موبايل غلط ٤٠٠ · إيميل غلط ٤٠٠ ·
//   كود الطرف والحد الائتماني مش قابلين للتعديل من هنا (بيتجاهلوا) · التعديل متسجل في التدقيق.
const H = require('./_wallet');
H.setup('profile');
const D = require('../db');
const PO = require('../portal');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [['a', 'PT-PR-A', 'portal', 'pr-a']]);
  const call = caller(PO);
  const put = (b) => call(['portal', 'me'], 'PUT', U.a, b);

  const r = await put({ name: 'محمد أحمد', phone: '01001234567', email: 'm@example.com', address: 'الجيزة' });
  ok('التعديل رد ٢٠٠', r.status === 200 && r.payload.ok === true, JSON.stringify(r.payload || r.error));
  const u = D.db.prepare('SELECT name,phone,email FROM users WHERE id=?').get(U.a.id);
  ok('الاسم اتغيّر', u.name === 'محمد أحمد', JSON.stringify(u));
  ok('الموبايل اتغيّر', u.phone === '01001234567', JSON.stringify(u.phone));
  ok('الإيميل اتغيّر', u.email === 'm@example.com', JSON.stringify(u.email));
  ok('العنوان على الطرف', D.db.prepare('SELECT address FROM parties WHERE code=?').get('PT-PR-A').address === 'الجيزة');
  ok('موبايل غلط ⇒ ٤٠٠', (await put({ phone: '12' })).status === 400);
  ok('إيميل غلط ⇒ ٤٠٠', (await put({ email: 'not-an-email' })).status === 400);
  const tryPriv = await put({ party: 'PT-OTHER', code: 'PT-OTHER', credit_limit: 999999 });
  const p2 = D.db.prepare('SELECT code,credit_limit FROM parties WHERE code=?').get('PT-PR-A');
  ok('كود الطرف ما اتغيّرش', p2.code === 'PT-PR-A', JSON.stringify(p2));
  ok('الحد الائتماني ما اتغيّرش', Number(p2.credit_limit || 0) === 0, JSON.stringify(p2.credit_limit));
  ok('التدقيق متسجل', D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='portal_profile_update'").get().c >= 1);
  done('CLIENT-PROFILE-EDIT');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
