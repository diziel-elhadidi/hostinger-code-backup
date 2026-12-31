'use strict';
// SIGNUP-NO-EMAIL-FIELD — بند: «صفحة «إنشاء حساب» مفيهاش حقل إيميل خالص؛ الإيميل بيتضاف بعدين من «بياناتي»».
// المطلوب: التسجيل بينجح من غير إيميل، والإيميل مش شرط.
const N = require('./_named')('SIGNUP-NO-EMAIL-FIELD');
const H = require('./_evharness').boot('signupmail');
(async () => {
  const phone = '01001119911';
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل بلا إيميل', phone, password: 'secret123', client_class: 'فرد', accept_terms: true, national_id: '30001161882707' } });
  N.ok(r.status === 200, 'التسجيل بينجح من غير حقل إيميل', String(r.status) + ' ' + String(r.body || '').slice(0, 140));
  const u = H.D.db.prepare('SELECT id,email FROM users WHERE phone=?').get(phone) || {};
  N.ok(!!u.id && !String(u.email || '').trim(), 'الحساب اتعمل والإيميل فاضي (مش شرط)', JSON.stringify({ id: u.id, email: u.email || null }));
  N.done();
})();
