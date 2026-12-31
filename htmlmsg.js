'use strict';
// ============================================================================
// htmlmsg.js — صفحات رسائل HTML بلغة الزائر (بند تدقيق النصوص ٣ — ١٨ ديسمبر ٢٠٢٦)
// كانت صفحات «محتاج تسجيل دخول» و«النسخة التجريبية» و«البوليصة غير جاهزة» عربي بس،
// ومفيش نسخة إنجليزية ولا اتجاه صفحة صح للإنجليزي.
// اللغة: ?lang=en صريح، وإلا كوكي dz_lang، وإلا أول لغة في Accept-Language.
// ============================================================================
function langOf(req) {
  try {
    const u = new URL(String((req && req.url) || '/'), 'http://x');
    const q = String(u.searchParams.get('lang') || '').toLowerCase();
    if (q === 'en' || q === 'ar') return q;
  } catch (e) {}
  try {
    const ck = String((req && req.headers && req.headers.cookie) || '');
    const m = ck.match(/(?:^|;\s*)dz_lang=(en|ar)\b/);
    if (m) return m[1];
  } catch (e) {}
  try {
    const al = String((req && req.headers && req.headers['accept-language']) || '').toLowerCase();
    const first = al.split(',')[0] || '';
    if (/^en\b/.test(first)) return 'en';
  } catch (e) {}
  return 'ar';
}

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// صفحة رسالة واحدة: نفس الشكل بالعربي والإنجليزي، والاتجاه بيتقلب مع اللغة
function msgPage(req, opt) {
  const o = opt || {};
  const lang = o.lang || langOf(req);
  const en = lang === 'en';
  const title = en ? (o.titleEn || o.titleAr || '') : (o.titleAr || o.titleEn || '');
  const body = en ? (o.bodyEn || o.bodyAr || '') : (o.bodyAr || o.bodyEn || '');
  const dir = en ? 'ltr' : 'rtl';
  // UI-311 (٣١ ديسمبر ٢٠٢٦): العنوان كان بيتعمله esc والنص لأ — فأي نص جاي من الداتا (اسم شركة/طرف/رسالة)
  //   كان بيتنفّذ كوسم. الافتراضي بقى آمن: النص بيتعمله esc. اللي عايز HTML حقيقي (زي لينك «ادخل من هنا»)
  //   بيمرر `raw: true` صريح — والنداءات دي متعدّدة على السطور تحت.
  const extra = o.raw ? body : '<h1>' + esc(title) + '</h1><p>' + esc(body) + '</p>';
  return '<!doctype html><html dir="' + dir + '" lang="' + lang + '"><meta charset="utf-8">' +
    (o.viewport === false ? '' : '<meta name="viewport" content="width=device-width,initial-scale=1">') +
    '<title>' + esc(title) + '</title><body style="' + (o.bodyStyle || 'font-family:system-ui;padding:40px;text-align:center') + '">' + extra + '</body></html>';
}

module.exports = { msgPage, langOf, esc };
