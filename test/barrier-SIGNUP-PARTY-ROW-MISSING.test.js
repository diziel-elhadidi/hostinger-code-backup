'use strict';
// ============================================================================
// test/barrier-SIGNUP-PARTY-ROW-MISSING.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «التسجيل بينجح و users.party مش null، بس مفيش صف في parties بعد التسجيل».
//   الفحص على راوت التسجيل الحقيقي (POST /api/signup): بعد النجاح لازم يكون فيه
//   صف parties بكود الحساب، ونفس الكود على users.party، ونوع الطرف صح.
//   node test/barrier-SIGNUP-PARTY-ROW-MISSING.test.js
// ============================================================================
const B = require('./_barrier').boot('signup-party');
const T = require('./_barrier').harness('SIGNUP-PARTY-ROW-MISSING');

(async () => {
  const phone = '01000009111';
  const r = await B.call('POST', '/api/signup', { body: { kind: 'client', name: 'شركة تسجيل تجربة', phone, password: 'TestPass12345', client_class: 'شركة', address: 'القاهرة' } });
  T.ok(r.status === 200, 'POST /api/signup → ٢٠٠', r.status + ' ' + String(r.body).slice(0, 200));

  const u = B.D.db.prepare('SELECT * FROM users WHERE username=? OR phone=?').get(phone, phone);
  T.ok(!!u, 'الحساب اتعمل', !!u);
  T.ok(!!(u && u.party), 'users.party مليان بعد التسجيل', u && u.party);

  const p = u && u.party ? B.D.db.prepare('SELECT * FROM parties WHERE code=?').get(u.party) : null;
  T.ok(!!p, 'وفيه صف parties بكود الحساب (مش null)', u && u.party);
  T.ok(!!p && /عميل/.test(String(p.type || '')), 'نوع الطرف عميل', p && p.type);
  T.ok(!!p && String(p.phone || '').replace(/\D/g, '').slice(-9) === phone.slice(-9), 'نفس رقم الموبايل على الطرف', p && p.phone);
  T.ok(!!p && (p.approval != null), 'وعليه حقل الموافقة (الحالة الإدارية مش ضايعة)', p && { status: p.status, approval: p.approval });

  // مفيش طرف مكرر لنفس الرقم
  const dup = B.D.db.prepare('SELECT COUNT(*) c FROM parties WHERE phone=?').get(phone).c;
  T.ok(dup === 1, 'صف طرف واحد بس لنفس الرقم', dup);
  T.done();
})();
