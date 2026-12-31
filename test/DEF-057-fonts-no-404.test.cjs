'use strict';
// ============================================================================
// test/DEF-057-fonts-no-404.test.cjs — DEF-057 (٣١ ديسمبر ٢٠٢٦)
//   العيب (تاب «ملاحظات»، شدة عادي): كل تحميل صفحة بيطلب /fonts/Alexandria-400-arabic.woff2
//   و/fonts/Alexandria-400-latin.woff2 — والملفات مش موجودة على السيرفر ⇒ ٤٠٤ على كل صفحة،
//   وطلبين ضايعين في كل تحميل.
//   الفحص على السيرفر الحقيقي: بنقرا الـCSS اللي المتصفح بيحمّله فعلًا، وبنطلب كل خط
//   بيشاور عليه ونتأكد إنه ٢٠٠ (مفيش ٤٠٤)، وإن مفيش إشارة لملفات Alexandria.
//   التشغيل: DZ_ENVGUARD_CI=1 node test/DEF-057-fonts-no-404.test.cjs
// ============================================================================
const H = require('./_evharness').boot('def057');

(async () => {
  const css = await H.call('GET', '/landing-widget.css');
  const body = String(css.body || '');
  H.ok(css.status === 200, '١) /landing-widget.css بيتخدم', css.status);
  H.ok(!/Alexandria-4\d\d-(arabic|latin)\.woff2/.test(body), '٢) الـCSS مش بيشاور على ملفات Alexandria غير الموجودة');

  const urls = [...new Set((body.match(/url\(\s*['"]?(\/fonts\/[^'")]+)['"]?\s*\)/g) || [])
    .map((m) => (m.match(/\/fonts\/[^'")]+/) || [''])[0]).filter(Boolean))];
  H.ok(urls.length > 0, '٣) الـCSS بيشاور على خطوط محلية', JSON.stringify(urls).slice(0, 160));
  const bad = [];
  for (const u of urls) {
    const r = await H.call('GET', u);
    if (r.status !== 200) bad.push(u + ' → ' + r.status);
  }
  H.ok(bad.length === 0, '٤) كل خط في الـCSS بيتخدم ٢٠٠ (مفيش ٤٠٤)', JSON.stringify(bad));

  // ٥) الملفين اللي كانوا بيرجّعوا ٤٠٤ مش مطلوبين من أي CSS بيخدمه السيرفر
  const a = await H.call('GET', '/fonts/Alexandria-400-arabic.woff2');
  H.ok(a.status === 404, '٥) الملف القديم نفسه لسه مش موجود (فإشارة ليه = ٤٠٤ — عشان كده اتشالت)', a.status);

  H.done();
})();
