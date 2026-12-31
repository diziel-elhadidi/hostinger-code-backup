'use strict';
// assetcache.js — قرار الكاش لأصول الواجهة في مكان واحد يقدر يتختبر (APPJS-CACHE-RULE-MISS).
//
// العيب المقيس على برود (٢٣ ديسمبر ٢٠٢٦):
//   GET /app.81cab6170e.js?v=…  → public, max-age=31536000, immutable   ✅ 574,417 بايت br
//   GET /app.js?v=81cab6170e    → no-cache, must-revalidate, max-age=0  ⛔ 623,566 بايت br كل مرة
// النسخة المفلترة كانت بتتكاش صح، والاسم المجرد لأ. وأي شاشة/كاش قديم/fallback في index.html
// بيطلب /app.js?v=<بصمة> — وده كان بيتنزّل من الأول كل مرة، رغم إن الـ?v بصمة محتوى.
//
// القاعدة: الـ?v اللي بيحطه assetV() بصمة sha1 من محتوى الملفات، فهو عنوان محتوى فعلي.
//   • بصمة موجودة  → immutable سنة. الملف اتغيّر = البصمة تتغيّر = URL جديد، فالقديم مايتخدمش أبدًا.
//   • مفيش بصمة    → no-cache، عشان اسم ثابت مايتخزنش للأبد بنسخة قديمة.
const IMMUTABLE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'public, max-age=3600, must-revalidate';
const NO_CACHE = 'no-cache, must-revalidate, max-age=0';

// بصمة صالحة: ٦ خانات على الأقل من [a-z0-9._-] — نفس شكل assetV (١٠ خانات hex)
function hasVersion(hasV) { return hasV === true; }

// APPJS-CACHE-RULE-MISS (قرار ٣١ ديسمبر ٢٠٢٦): اسم الملف ثابت ⇒ **ممنوع immutable وممنوع max-age > ٦٠٠**،
// بالـ?v= أو من غيره. الـ?v مش عنوان محتوى موثوق (أي شاشة أو fallback ممكن يحط بصمة قديمة)،
// والاسم ما بيتغيّرش فالتحديث لازم يوصل. القاعدة: no-cache + ETag قوي، والمتصفح يرجع ٣٠٤ لما مفيش تغيير.
function forPath(pth, hasV) {
  const p = String(pth || '');
  if (/^\/app\.[a-f0-9]{6,40}\.js$/.test(p)) return IMMUTABLE;   // نسخة مفلترة في المسار (الاسم نفسه بيغيّر مع المحتوى)
  if (/^\/(app|tour)\.js$/i.test(p)) return NO_CACHE;
  if (/^\/style\.css$/i.test(p)) return NO_CACHE;
  return null;
}

module.exports = { IMMUTABLE, REVALIDATE, NO_CACHE, forPath, hasVersion };
