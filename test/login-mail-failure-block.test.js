'use strict';
// LOGIN-BLOCKS-ON-MAIL-FAILURE — POST /api/login ما يستناش إرسال كود الإيميل من غير سقف.
// قبل الإصلاح: لو قناة الإيميل علّقت، طلب الدخول بيفضل معلّق (الهارنس بيرجّع timeout) والتطبيق بيتسدّ.
// بعده: الطلب بيرد 503 في حدود السقف، والنظام بيفضل بيرد بعده (‎/api/meta).
process.env.DIZIEL_LOGIN_SEND_TIMEOUT_MS = '1200';   // سقف قصير للاختبار — لازم قبل تحميل السيرفر
const H = require('./_evharness').boot('loginmail');
process.env.DIZIEL_TEST_FAST_LOGIN = '0';            // لازم نعدّي بوابة الدخول السريع عشان نوصل لمسار كود الإيميل

(async () => {
  H.D.setSetting('twofa_login_required', true);   // عبر الدالة الرسمية عشان كاش الإعدادات يتصفّر
  H.D.setSetting('staff_login_otp', true);

  const PT = require('../portal');
  H.user('qa-loginmail', PT.ROLE, { email: 'qa-loginmail@gmail.com', email_verified: 1, party: 'CL-9001' });

  // قناة إيميل بتعلّق للأبد — نفس اللي بيحصل لما سيرفر SMTP يفضل ساكت
  const p = require.resolve('../channels');
  require.cache[p] = { id: p, filename: p, loaded: true, exports: { CHANNELS: {}, active: () => ({ id: 'hang', available: () => true, why: () => 'test_hang', send: () => new Promise(() => {}) }) } };

  await H.call('GET', '/api/version', {});   // تسخين أول طلب عشان القياس يبقى على مسار الدخول نفسه
  const t0 = Date.now();
  const r = await H.call('POST', '/api/login', { body: { username: 'qa-loginmail', password: 'pw-qa-loginmail' } });
  const ms = Date.now() - t0;

  H.ok('LOGIN-BLOCKS-ON-MAIL-FAILURE · الدخول بيرد ومابيعلّقش لما إرسال الكود يعلّق', !r.timeout && r.status === 503, 'status=' + r.status + ' timeout=' + !!r.timeout + ' ms=' + ms);
  H.ok('LOGIN-BLOCKS-ON-MAIL-FAILURE · الرد جه في حدود السقف (أقل من ٤ ثواني)', ms < 4000, ms + 'ms');

  const meta = await H.call('GET', '/api/version', {});
  H.ok('LOGIN-BLOCKS-ON-MAIL-FAILURE · النظام لسه بيرد بعد الطلب المعلّق (‎/api/version)', !meta.timeout && meta.status === 200, 'status=' + meta.status + ' timeout=' + !!meta.timeout);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
