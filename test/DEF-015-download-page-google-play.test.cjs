'use strict';
// ============================================================================
// test/DEF-015-download-page-google-play.test.cjs — DEF-015 (٣١ ديسمبر ٢٠٢٦)
//   العيب (تاب «ملاحظات»، شدة خطير): صفحة /download كانت بتوعد بتحميل APK مباشر
//   («آخر نسخة من كل تطبيق مباشرة بصيغة APK. التحميل مفتوح بدون تسجيل دخول»)
//   وده مخالف لقرار محمد إن كل التحميل من Google Play.
//   الفحص هنا على السيرفر الحقيقي: GET /download على الكود الحقيقي ونقرا الـHTML اللي
//   المستخدم بيشوفه فعلًا — مش grep على الملف.
//   التشغيل: DZ_ENVGUARD_CI=1 node test/DEF-015-download-page-google-play.test.cjs
// ============================================================================
const H = require('./_evharness').boot('def015');

(async () => {
  const r = await H.call('GET', '/download');
  const b = String(r.body || '');
  H.ok(r.status === 200, '١) صفحة /download بترد ٢٠٠', r.status);
  H.ok(b.length > 200, '٢) الصفحة فيها HTML فعلي', b.length);

  // ٣) مفيش أي وعد/إشارة لملف تطبيق مباشر
  H.ok(!/\.apk/i.test(b), '٣) مفيش أي ذكر لملف .apk في الصفحة');
  H.ok(!/بدون\s*تسجيل\s*دخول/.test(b), '٤) مفيش وعد «التحميل مفتوح بدون تسجيل دخول»');
  H.ok(!/بصيغة\s*APK/i.test(b), '٥) مفيش نص «بصيغة APK»');

  // ٦) اللينكات: مفيش تحميل ملف، وكل لينكات التطبيقات على المتجر
  const links = (b.match(/href="([^"]+)"/g) || []).map((s) => s.slice(6, -1));
  const files = links.filter((u) => /\.(apk|aab)(\?|#|$)/i.test(u) || /\/downloads?\//i.test(u));
  H.ok(files.length === 0, '٦) مفيش لينك تحميل ملف تطبيق', JSON.stringify(files).slice(0, 160));

  const store = links.filter((u) => /play\.google\.com/.test(u));
  H.ok(store.length >= 1, '٧) فيه لينكات على Google Play', store.length);
  H.ok(
    store.every((u) => /^https:\/\/play\.google\.com\/store\/apps\/details\?id=app\.diziel\./.test(u)),
    '٨) كل لينكات المتجر بصيغة صفحة تطبيق حقيقية',
    JSON.stringify(store).slice(0, 200)
  );

  // ٩) النص بيقول إن التثبيت من المتجر
  H.ok(/Google Play|جوجل بلاي/.test(b), '٩) الصفحة بتقول إن التثبيت من Google Play');

  H.done();
})();
