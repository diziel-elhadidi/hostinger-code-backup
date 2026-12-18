// i18n/lang.js — لغة الطلب وترجمة النص من القاموس
// القاعدة: اللغة من ?lang=en أو Accept-Language، والأصل عربي لو مفيش حاجة.
const idx = require('./index.js');

function langOf(req) {
  try {
    const u = new URL(req.url || '/', 'http://x');
    const q = (u.searchParams.get('lang') || '').toLowerCase();
    if (q === 'en' || q === 'ar') return q;
  } catch (e) {}
  const h = String((req.headers && req.headers['accept-language']) || '').toLowerCase();
  if (h.startsWith('en')) return 'en';
  return 'ar';
}

// t('نص عربي', 'en') -> الإنجليزي من القاموس، ولو مفيش مدخل يرجّع العربي زي ما هو.
function t(ar, lang) {
  if (lang !== 'en') return ar;
  const e = idx.en(ar);
  return (e && e.trim()) ? e : ar;
}

function dir(lang) { return lang === 'en' ? 'ltr' : 'rtl'; }

// html('<title>', '<body>', lang) -> مستند كامل باللغة والاتجاه الصح
function doc(title, body, lang) {
  return '<!doctype html><html lang="' + lang + '" dir="' + dir(lang) + '">' +
    '<meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + t(title, lang) + '</title>' + body + '</html>';
}

// html(markup, lang) — بيمشي على أي نص عربي جوه الماركب ويستبدله بالإنجليزي من القاموس.
// بيستخدم النص الكامل بين الماركب، ويسيب أي نص مش موجود في القاموس زي ما هو.
function html(markup, lang) {
  if (lang !== 'en') return markup;
  const RUN = /[\u0600-\u06FF][\u0600-\u06FF\s\.\-،؛:؟…«»()0-9٠-٩%\/\\]*/g;
  return String(markup).replace(RUN, (run) => {
    const key = run.trim();
    if (!key) return run;
    const e = idx.en(key);
    if (e && e.trim()) return run.replace(key, e);
    return run;
  });
}

// arabicLeft(markup) — عدد الحروف العربية الباقية، للتحقق قبل النشر.
function arabicLeft(markup) {
  const m = String(markup).replace(/<script[\s\S]*?<\/script>/gi, ' ').match(/[\u0600-\u06FF]/g);
  return m ? m.length : 0;
}

module.exports = { langOf, t, dir, doc, html, arabicLeft };
