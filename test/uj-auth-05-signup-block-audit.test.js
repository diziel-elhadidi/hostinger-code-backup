'use strict';
// test/uj-auth-05-signup-block-audit.test.js — UJ-AUTH-05
// الفحص اللي كان ناقص: حساب بوابة طلب تسجيله اترفض — الدخول بيتمنع، والمنع بيتكتب في التدقيق
// بسطر login_blocked_signup (التغيير اللي اتضاف في guards.js). + الحاجز لسه بيمسك العمليات الحساسة.
// التشغيل: node test/uj-auth-05-signup-block-audit.test.js
const H = require('./_evharness').boot('ujauth05b');

(async () => {
  const uid = H.user('qa-rejected-portal', 'portal', { email_verified: 0, phone_verified: 0 });
  H.ins('signups', { user_id: uid, kind: 'portal', name: 'حساب مرفوض', status: 'مرفوض', reason: 'بيانات ناقصة' });

  let r = await H.call('POST', '/api/login', { body: { username: 'qa-rejected-portal', password: 'pw-qa-rejected-portal' } });
  H.ok('دخول حساب مرفوض طلب تسجيله → 403', r.status === 403, r.status + ' ' + String(r.body).slice(0, 200));
  H.ok('الرسالة بتقول «تم رفض طلب التسجيل»', /تم رفض طلب التسجيل/.test(String(r.body || '')), String(r.body).slice(0, 200));

  const aud = H.db.prepare("SELECT * FROM audit WHERE action='login_blocked_signup'").all();
  H.ok('سطر تدقيق login_blocked_signup اتكتب مرة واحدة', aud.length === 1, 'rows=' + aud.length);
  H.ok('سطر التدقيق مربوط بالحساب الصح', !aud.length || String(aud[0].code) === String(uid), JSON.stringify(aud[0] || {}).slice(0, 200));

  // الحاجز لسه شغال على عملية حساسة (منع انحدار)
  const ck = H.sess(H.user('qa-unv-op2', 'operations', { email_verified: 0, phone_verified: 0 }));
  r = await H.call('POST', '/api/operations/OP-1/settle', { cookie: ck, body: {} });
  const isGate = r.status === 403 && !!(r.json && r.json.need_verify === true);
  H.ok('POST operations/:code/settle لغير المتحقق → 403 حاجز تحقق', isGate, r.status + ' ' + String(r.body).slice(0, 160));

  H.done();
})();
