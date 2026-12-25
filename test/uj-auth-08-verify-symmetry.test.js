'use strict';
// test/uj-auth-08-verify-symmetry.test.js — UJ-AUTH-08 (٢٥ ديسمبر ٢٠٢٦)
// البند: «عدم تماثل في حارس التحقق: قبول الربط مفتوح ورفضه مقفول لغير المتحقق».
// يعني: غير المتحقق يقدر يعمل approve لحاجة حساسة (زي قبول ربط) لكن ما يقدرش يعمل reject.
// العقد: كل فعل حساس في VERIFY_SENSITIVE بيتقفل للغير متحقق بنفس الطريقة، سواء كان قبول أو رفض.
const H = require('./_ujops');
H.boot('auth08');
const G = require('../guards');
const t = H.harness();

const UNVERIFIED = { id: 1, username: 'qa', email_verified: 0, phone_verified: 0 };
const VERIFIED = { id: 2, username: 'qa2', email_verified: 1, phone_verified: 0 };
const blocked = (u, path, method) => { const r = G.verifyGate(u, path, method); return !!(r && r.need_verify); };

console.log('== التماثل: كل فعل حساس = نفس الحكم على القبول والرفض ==');
const pairs = [
  [['partnergrants', '5', 'approve'], ['partnergrants', '5', 'reject']],
  [['operations', 'OP-1', 'approve'], ['operations', 'OP-1', 'reject']],
  [['settle', 'OP-1'], ['unsettle', 'OP-1']],
];
for (const [a, b] of pairs) {
  for (const m of ['POST', 'PUT']) {
    t.ok('غير المتحقق ممنوع من ' + a.join('/') + ' (' + m + ')', blocked(UNVERIFIED, a, m));
    t.ok('غير المتحقق ممنوع من ' + b.join('/') + ' (' + m + ') — مفيش عدم تماثل', blocked(UNVERIFIED, b, m));
    t.ok('الحكمين متساويين: ' + a[a.length - 1] + ' == ' + b[b.length - 1] + ' (' + m + ')',
      blocked(UNVERIFIED, a, m) === blocked(UNVERIFIED, b, m));
  }
}

console.log('== المتحقق بيعدي، والقراءة (GET) مش حساسة ==');
t.ok('المتحقق بيعدي على approve', !blocked(VERIFIED, ['partnergrants', '5', 'approve'], 'POST'));
t.ok('المتحقق بيعدي على reject', !blocked(VERIFIED, ['partnergrants', '5', 'reject'], 'POST'));
t.ok('GET مش متأثر (مش كتابة)', !blocked(UNVERIFIED, ['partnergrants', '5', 'approve'], 'GET'));
t.ok('مفيش مستخدم = مسموح (الحارس مش بيعطّل المجهول هنا)', G.verifyGate(null, ['approve'], 'POST') === null);

console.log('== المصدر: الفعلين معرّفين في نفس الجدول بنفس الطرق ==');
const src = H.read('guards.js');
const row = (k) => { const m = src.match(new RegExp('\\b' + k + ':\\s*\\[([^\\]]*)\\]')); return m ? m[1].replace(/[\s']/g, '').split(',').filter(Boolean) : null; };
const ap = row('approve'), rj = row('reject');
t.ok('approve وreject موجودين في VERIFY_SENSITIVE', !!ap && !!rj, { ap, rj });
t.ok('نفس الطرق بالحرف للفعلين', JSON.stringify(ap) === JSON.stringify(rj), { ap, rj });
t.ok('POST وPUT الاتنين مقفولين في الفعلين', ap.includes('POST') && ap.includes('PUT') && rj.includes('POST') && rj.includes('PUT'));

t.done();
