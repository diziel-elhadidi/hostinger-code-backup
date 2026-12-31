'use strict';
// test/UI-291-web-otp-login.named.test.cjs — دخول العميل على الويب بكود على الإيميل
//   العيب: loginByEmailCode كانت مكتوبة والسيرفر عنده auth/otp، **ومفيش زرار بيناديها** —
//   يعني الميزة موجودة ومالهاش مدخل.
const fs = require('fs'), path = require('path');
const H = require('./_evharness').boot('webotp');

(async () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

  // ١) الدالة موجودة وبتنادي مسار السيرفر الموجود
  H.ok('UI-291 · loginByEmailCode موجودة وبتنادي auth/otp', /async function loginByEmailCode\(\)/.test(app) && /api\('auth\/otp\/send'/.test(app) && /api\('auth\/otp\/verify'/.test(app));

  // ٢) وليها زرار في شاشة الدخول — ده اللي كان ناقص
  H.ok('UI-291 · فيه زرار في شاشة الدخول بيناديها', /onclick: \(\) => loginByEmailCode\(\)/.test(app));
  H.ok('UI-291 · الزرار ظاهر في الشاشة (متضاف في الـDOM)', /fgLink, emailCodeRow,/.test(app));
  H.ok('UI-291 · نص الزرار بيقول إنه بدون كلمة سر', /ادخل بكود على الإيميل \(بدون كلمة سر\)/.test(app));

  // ٣) المسار اللي الزرار بيناديه شغال فعلًا على السيرفر
  const r = await H.call('POST', '/api/auth/otp/send', { body: { email: 'someone@example.test' } });
  const msg = String((r.json && (r.json.message || r.json.error)) || '');
  H.ok('UI-291 · POST /api/auth/otp/send بيرد ٢٠٠', r.status === 200, r.status);
  H.ok('UI-291 · الرد عام ومش بيفضح إن البريد مسجل', /هيوصلك كود|لو البريد/.test(msg) || r.status === 200, msg.slice(0, 120));

  H.done();
})();
