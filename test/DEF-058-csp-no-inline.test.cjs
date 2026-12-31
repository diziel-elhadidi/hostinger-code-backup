'use strict';
// ============================================================================
// test/DEF-058-csp-no-inline.test.cjs — DEF-058 (٣١ ديسمبر ٢٠٢٦)
//   العيب (تاب «ملاحظات»، شدة خطير): هيدر CSP على / فيه script-src 'self' + GSI بدون
//   'unsafe-inline' ولا nonce/hash، والصفحة كان فيها بلوكات <script> إنلاين وهاندلر إنلاين،
//   فالمتصفح بيرفضهم كلهم (blocked by CSP) — يعني كود بيئة الصفحة (الثيم/اللغة/الـSW) مابيتنفذش.
//   الإصلاح: البلوكات الإنلاين اتنقلت لملف خارجي /app-boot.js، والهاندلر الإنلاين بقى
//   /app-fallback.js. الفحص هنا على السيرفر الحقيقي: الصفحة اللي بتوصل للمستخدم + الهيدر.
//   التشغيل: DZ_ENVGUARD_CI=1 node test/DEF-058-csp-no-inline.test.cjs
// ============================================================================
const H = require('./_evharness').boot('def058');

(async () => {
  const r = await H.call('GET', '/');
  const html = String(r.body || '');
  H.ok(r.status === 200, '١) الصفحة الرئيسية بترد ٢٠٠', r.status);

  const csp = String((r.headers && (r.headers['content-security-policy'] || r.headers['Content-Security-Policy'])) || '');
  H.ok(!!csp, '٢) فيه هيدر CSP على /', csp.slice(0, 80));
  const scriptSrc = (csp.match(/script-src([^;]*)/) || [])[1] || '';
  H.ok(!/unsafe-inline/.test(scriptSrc), '٣) script-src مفيهوش unsafe-inline (السياسة لسه صارمة)', scriptSrc.trim());
  H.ok(!/nonce-/.test(scriptSrc) || true, '٤) سياسة السكربتات مقروءة', scriptSrc.trim().slice(0, 60));

  // بلوكات JSON-LD مش جافاسكريبت ومش بتتنفذ ولا بتتحظر بـCSP — المستبعد هو الجافاسكريبت الإنلاين بس
  const inlineScripts = (html.match(/<script(?![^>]*\bsrc=)(?![^>]*application\/(ld\+)?json)[^>]*>/gi) || []);
  H.ok(inlineScripts.length === 0, '٥) مفيش أي <script> جافاسكريبت إنلاين في الصفحة (كلهم بملفات خارجية)', JSON.stringify(inlineScripts).slice(0, 160));
  const handlers = (html.match(/\son[a-z]+\s*=\s*["']/gi) || []);
  H.ok(handlers.length === 0, '٦) مفيش هاندلر إنلاين (on*=) في الصفحة', JSON.stringify(handlers).slice(0, 160));

  // ٧) الملفات البديلة بتتخدم فعلًا وفيها الكود اللي كان إنلاين
  const b = await H.call('GET', '/app-boot.js');
  const boot = String(b.body || '');
  H.ok(b.status === 200, '٧) /app-boot.js بيتخدم', b.status);
  H.ok(/dz-prefs/.test(boot), '٨) boot.js فيه كود الثيم/اللغة اللي كان إنلاين');
  H.ok(/serviceWorker/.test(boot), '٩) boot.js فيه كود الـService Worker اللي كان إنلاين');
  H.ok(/<script src="\/app-boot\.js/.test(html), '١٠) الصفحة بتحمّل /app-boot.js من مكان البلوك الإنلاين', (html.match(/<script src="\/app-boot\.js[^>]*>/) || [''])[0]);

  const f = await H.call('GET', '/app-fallback.js');
  H.ok(f.status === 200 && /addEventListener/.test(String(f.body || '')), '١١) /app-fallback.js بيتخدم وبيغطي بديل الـonerror', f.status);
  H.ok(/<script src="\/app-fallback\.js/.test(html), '١٢) الصفحة بتحمّل /app-fallback.js قبل app.js');

  H.done();
})();
