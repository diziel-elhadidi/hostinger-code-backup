'use strict';
// ============================================================================
// PUBLIC-SHELL-STATIC-BYPASS — الصفحات الداخلية (public/*.html) ما تتخدمش من غير تسجيل دخول.
//   الفحص بينادي السيرفر الحقيقي: صفحة داخلية من غير جلسة = 401 (صفحة «محتاج تسجيل دخول»)،
//   وصفحة عامة = 200، والصفحة الداخلية بالجلسة = 200.
//   node test/PUBLIC-SHELL-STATIC-BYPASS.test.js
// ============================================================================
const H = require('./_evharness').boot('shellbypass');
const ADMIN = H.sess(H.user('sb_admin', 'admin', {}));
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

(async () => {
  const anon = await H.call('GET', '/control.html', {});
  ok(anon.status === 401, 'صفحة داخلية من غير جلسة = 401', String(anon.status));
  ok(/تسجيل الدخول|Sign in|محتاج/.test(String(anon.body || '')), 'الرد صفحة دخول مولّدة مش الملف خام', String(anon.body || '').slice(0, 120));

  const pub = await H.call('GET', '/index.html', {});
  ok(pub.status === 200, 'صفحة عامة (index) = 200 من غير جلسة', String(pub.status));

  const withSess = await H.call('GET', '/control.html', { cookie: ADMIN });
  ok(withSess.status === 200, 'نفس الصفحة الداخلية بالجلسة = 200', String(withSess.status));

  // المسار النظيف بدون .html بيمشي على نفس القاعدة
  const clean = await H.call('GET', '/control', {});
  ok([401, 302, 403, 404].includes(clean.status), 'المسار النظيف من غير جلسة مش بيوصل للملف', String(clean.status));

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
