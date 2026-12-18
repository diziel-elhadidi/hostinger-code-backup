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

// html(markup, lang) — ترجمة نصوص الصفحة الظاهرة بس.
// ممنوع يلمس <script> أو <style> أو أي attribute — بس عُقد النص بين الوسوم.
// بيرجّع { html, replaced, untranslated, textRuns } عشان تقدر تحكم قبل النشر.
const SKIP = /(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->|<[^>]+>)/gi;
const AR_RUN = /[\u0600-\u06FF][\u0600-\u06FF\s\.\-،؛:؟…«»()0-9٠-٩%\/\\]*/g;

function translateMarkup(markup, lang) {
  const src = String(markup);
  if (lang !== 'en') return { html: src, replaced: [], untranslated: [], textRuns: 0 };
  const parts = src.split(SKIP);
  const replaced = [];
  const untranslated = [];
  let textRuns = 0;
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) continue;
    const seg = parts[i];
    if (!/[\u0600-\u06FF]/.test(seg)) continue;
    parts[i] = seg.replace(AR_RUN, (run) => {
      const key = run.trim();
      if (!key) return run;
      textRuns++;
      const e = idx.en(key);
      if (e && e.trim()) { replaced.push({ ar: key, en: e }); return run.replace(key, e); }
      untranslated.push(key);
      return run;
    });
  }
  return { html: parts.join(''), replaced, untranslated, textRuns };
}

function html(markup, lang) { return translateMarkup(markup, lang).html; }

function arabicLeft(markup) {
  const parts = String(markup).split(SKIP);
  let n = 0;
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) continue;
    const m = parts[i].match(/[\u0600-\u06FF]/g);
    if (m) n += m.length;
  }
  return n;
}

module.exports = { langOf, t, dir, doc, html, translateMarkup, arabicLeft };
