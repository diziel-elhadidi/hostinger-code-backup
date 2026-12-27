'use strict';
// UJ-AUTH-05/07-NOT-ON-PROD — «verifygate مش في أي ملف كود على برود — البوابة نفسها مش مركّبة».
// السلوك المقاس على السيرفر الحقيقي: حساب غير متحقق (لا إيميل ولا موبايل مؤكد) بيعمل
// عملية حساسة حقيقية في آخر المسار (operations/:code/settle) ⇒ لازم 403 need_verify.
const H = require('./_evharness').boot('itverifygate');

(async () => {
  const _uid = H.user('qa-it-unv', 'operations', { email_verified: 0, phone_verified: 0 });
  const unv = H.sess(_uid);
  const _fx = H.db.prepare('SELECT count(*) c FROM users WHERE id=?').get(_uid).c;
  H.ok('UJ-AUTH-05/07-NOT-ON-PROD · الفيكستشر: المستخدم غير المتحقق موجود في users قبل القياس', _fx === 1, 'rows=' + _fx);

  const ver = H.sess(H.user('qa-it-ver', 'admin', { email_verified: 1, phone_verified: 0 }));
  const isGate = (r) => r.status === 403 && !!(r.json && r.json.need_verify === true);
  let r = await H.call('POST', '/api/operations/OP-1/settle', { cookie: unv, body: {} });
  H.ok('UJ-AUTH-05/07-NOT-ON-PROD · settle لحساب غير متحقق → 403 need_verify', isGate(r), 'status=' + r.status + ' body=' + String(r.body).slice(0, 160));
  r = await H.call('POST', '/api/ledger/L-1/approve', { cookie: unv, body: {} });
  H.ok('UJ-AUTH-05/07-NOT-ON-PROD · approve قيد لحساب غير متحقق → 403 need_verify', isGate(r), 'status=' + r.status + ' body=' + String(r.body).slice(0, 160));
  r = await H.call('GET', '/api/operations', { cookie: unv });
  H.ok('UJ-AUTH-05/07-NOT-ON-PROD · القراءة (GET operations) مش محجوزة', !isGate(r), 'status=' + r.status);
  r = await H.call('POST', '/api/operations/OP-1/settle', { cookie: ver, body: {} });
  H.ok('UJ-AUTH-05/07-NOT-ON-PROD · المتحقق بيعدي من الحاجز (مش 403 need_verify)', !isGate(r), 'status=' + r.status);
  H.done();
})().catch((e) => { console.log('✗ CRASH ' + (e && e.stack || e)); process.exit(1); });
