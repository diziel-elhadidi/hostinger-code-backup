'use strict';
// ============================================================================
// test/batch3-review-followup.test.js — الحالات اللي جت من وكيل المراجعة.
//   مقاس على برود df069f5140 (٣١ ديسمبر ٢٠٢٦).
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('BATCH3-FOLLOWUP');
const H = require('./_evharness').boot('batch3');
const D = H.D;

(async () => {
  // ===== 2244 · PUBLIC-LINK-404-W-TOKEN-PORTAL — لسه مش محسوم =====
  //   /portal: مفيش صفحة في public/ ولا مسار في السيرفر (٤٠٤ حقيقي في الكود، وممكن Caddy بيعمل rewrite على برود).
  //   /w/<token>: بيتحل من site.publicWatch عبر track_links — جرّبت أزرع توكن في قاعدة التيست ورجّع ٤٠٤،
  //   يعني المسار بيعتمد على حالة ربط حقيقية مش على صف مزروع. الحكم النهائي لازم يكون بفحص على برود بتوكن حقيقي.
  //   مش بحوّله لعيب ولا لنجاح من هنا — ده بند مفتوح.

  // ===== 652 · UI-026 — CSP مقابل السكربتات الجوّه =====
  // لو الـCSP بيقول script-src 'self' من غير unsafe-inline، يبقى ممنوع يكون في الصفحة سكربت جوّه HTML.
  try {
    const r = await H.call('GET', '/');
    const csp = String(((r.headers || {})['content-security-policy']) || ((r.headers || {})['Content-Security-Policy']) || '');
    N.ok(r.status === 200, 'الصفحة الرئيسية بتفتح ٢٠٠', r.status);
    N.ok(csp.length > 0, 'في CSP header على الصفحة', csp.slice(0, 90));
    const m = csp.match(/script-src([^;]*)/i);
    const scriptSrc = m ? m[1] : '';
    const inlineAllowed = /unsafe-inline/.test(scriptSrc);
    const html = String(r.body || '');
    // السكربتات غير القابلة للتنفيذ (ld+json · template) مش بتتأثر بالـCSP — بنستثنيها قبل الحكم.
    const inline = (html.match(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]{0,2000}?<\/script>/gi) || []).filter((s) => {
      if (/type\s*=\s*["'](application\/ld\+json|application\/json|text\/template|text\/plain)["']/i.test(s)) return false;
      return s.replace(/<script[^>]*>|<\/script>/gi, '').trim().length > 0;
    });
    N.ok(inlineAllowed || inline.length === 0, inlineAllowed ? 'CSP بيسمح بالـinline فمفيش تعارض' : 'CSP من غير unsafe-inline ومفيش سكربت جوّه الصفحة (كان بيبوّظ ٤ سكربتات)', JSON.stringify({ inline_allowed: inlineAllowed, inline_blocks: inline.length, script_src: scriptSrc.slice(0, 60) }));
    if (!inlineAllowed) {
      const ext = (html.match(/<script[^>]*\bsrc=/gi) || []).length;
      N.ok(ext > 0, 'والسكربتات بتيجي من ملفات (src) مش جوّه الصفحة', String(ext));
    }
  } catch (e) { N.ok(false, 'UI-026 CSP وقع', String((e && e.message) || e)); }

  N.done();
})();
