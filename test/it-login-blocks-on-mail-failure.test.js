'use strict';
// LOGIN-BLOCKS-ON-MAIL-FAILURE — POST /api/login ما يستناش إرسال كود الإيميل من غير سقف زمني.
// الأب (قبل الإصلاح): قناة الإيميل بتعلّق ⇒ طلب الدخول معلّق (timeout) والسيرفر بيتسدّ.
// الإصلاح: الطلب بيرد 503 في حدود السقف، والسيرفر بيفضل بيرد.
process.env.DIZIEL_LOGIN_SEND_TIMEOUT_MS = '1200';
const H = require('./_evharness').boot('itloginmail');
process.env.DIZIEL_TEST_FAST_LOGIN = '0';

(async () => {
  H.D.setSetting('twofa_login_required', true);
  H.D.setSetting('staff_login_otp', true);
  const PT = require('../portal');
  H.user('qa-it-loginmail', PT.ROLE, { email: 'qa-it-loginmail@gmail.com', email_verified: 1, party: 'CL-9001' });
  const _fx1 = H.db.prepare("SELECT count(*) c FROM users WHERE username='qa-it-loginmail'").get().c;
  H.ok('LOGIN-BLOCKS-ON-MAIL-FAILURE · الفيكستشر: صف المستخدم موجود في users قبل القياس', _fx1 === 1, 'rows=' + _fx1);

  const p = require.resolve('../channels');
  require.cache[p] = { id: p, filename: p, loaded: true, exports: { CHANNELS: {}, active: () => ({ id: 'hang', available: () => true, why: () => 'test_hang', send: () => new Promise(() => {}) }) } };

  await H.call('GET', '/api/health', {});
  const t0 = Date.now();
  const r = await H.call('POST', '/api/login', { body: { username: 'qa-it-loginmail', password: 'pw-qa-it-loginmail' } });
  const ms = Date.now() - t0;

  H.ok('LOGIN-BLOCKS-ON-MAIL-FAILURE · الدخول بيرد 503 ومابيعلّقش لما إرسال الكود يعلّق', !r.timeout && r.status === 503, 'status=' + r.status + ' timeout=' + !!r.timeout + ' ms=' + ms);
  H.ok('LOGIN-BLOCKS-ON-MAIL-FAILURE · الرد جه في حدود السقف (أقل من ٤ ثواني)', ms < 4000, ms + 'ms');
  const live = await H.call('GET', '/api/health', {});
  H.ok('LOGIN-BLOCKS-ON-MAIL-FAILURE · السيرفر لسه بيرد بعد الطلب (‎/api/health)', !live.timeout && live.status === 200, 'status=' + live.status + ' timeout=' + !!live.timeout);
  H.done();
})().catch((e) => { console.log('✗ CRASH ' + (e && e.stack || e)); process.exit(1); });
