'use strict';
// LOGIN-BLOCKS-ON-MAIL-FAILURE — طلب الدخول مابيعلّقش لو إرسال كود الإيميل علّق.
// العيب: `await CH.send(...)` جوّه /api/login — سيرفر إيميل معلّق = طلب دخول معلّق للأبد
// (وبعده /api/meta، والتطبيق يقف لحد إعادة التشغيل).
// الإصلاح 07c4345e: سقف زمني (DIZIEL_LOGIN_SEND_TIMEOUT_MS) ورد 503 بدل التعليق. الأب: fabe3f33.
//   node test/login-send-timeout.behavior.test.cjs
process.env.DIZIEL_LOGIN_SEND_TIMEOUT_MS = '400';   // قبل تحميل السيرفر — السقف بيتقرا وقت التحميل
const H = require('./_evharness').boot('loginsend');

// الهارنس بيشغّل FAST_LOGIN (بيتخطى الكود) — التيست محتاج مسار الكود الحقيقي
process.env.DIZIEL_TEST_FAST_LOGIN = '0';
// إرسال الكود بيعلّق للأبد (سيرفر إيميل مش بيرد) — ستَب على القناة، مش تعديل في كود الإنتاج
try {
  const chPath = require.resolve('../channels');
  const real = require('../channels');
  const hang = { id: 'stub', send: () => new Promise(() => { }), why: () => 'stub: send hangs', available: () => true };
  require.cache[chPath] = {
    id: chPath, filename: chPath, loaded: true,
    exports: Object.assign({}, real, { active: () => hang }),
  };
} catch (e) { console.log('WARN: تعذّر تثبيت stub الإرسال — ' + e.message); }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  const pw = 'pw-lg01';
  const hh = H.D.hashPw(pw);
  H.ins('users', { username: 'lg01', name: 'lg01', role: 'portal', active: 1, must_change: 0, email: 'lg01.mailtest@gmail.com', email_verified: 1, salt: hh.salt, hash: hh.hash });
  try { H.D.setSetting('twofa_login_required', true, 'test'); H.D.setSetting('portal_login_otp', true, 'test'); H.D.setSetting('otp_breakglass_until', '', 'test'); } catch (e) { console.log('WARN setSetting: ' + e.message); }

  const t0 = Date.now();
  const r = await H.call('POST', '/api/login', { body: { username: 'lg01', password: pw } });
  const ms = Date.now() - t0;

  ok(!r.timeout, 'LOGIN-BLOCKS-ON-MAIL-FAILURE: طلب الدخول رجع (مش معلّق) رغم إن الإرسال معلّق', { ms, timeout: !!r.timeout });
  ok(r.status === 503, 'LOGIN-BLOCKS-ON-MAIL-FAILURE: الرد ٥٠٣ «الإرسال أخد وقت أطول» بدل تعليق', { status: r.status, body: String(r.body || '').slice(0, 160) });
  ok(ms < 2000, 'LOGIN-BLOCKS-ON-MAIL-FAILURE: الرد جه في حدود السقف الزمني', ms);
  let aud = 0;
  try { aud = H.db.prepare("SELECT count(*) c FROM audit WHERE action='login_otp_send_timeout'").get().c; } catch (e) { aud = 0; }
  ok(aud >= 1, 'LOGIN-BLOCKS-ON-MAIL-FAILURE: انتهاء المهلة اتسجل في التدقيق', aud);

  try { H.server.close(); } catch (e) { }
  console.log('\n' + (fail ? '✗' : '✓') + ' LOGIN-BLOCKS: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
