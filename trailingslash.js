'use strict';
// ============================================================================
// PROD-TRAILING-SLASH (2026-12-22)
// العيب: /privacy/ كان ٤٠٤ بينما /terms/ ٢٠٠ — نفس الصفحة بتشتغل بسلاش وبدونه حسب إن
// كان ليها راوت صريح ولا لأ. الفحص الحي: ٣ مسارات مكسورة — /privacy/ · /how-we-work/ · /partners/.
// الحل: أي مسار نضيف بينتهي بسلاش وله ملف .html في public بيتعامل زي نسخته من غير سلاش.
// المجلدات (/site-preview/privacy/ · /app/client/) بتسيب زي ما هي.
//   normalize(pth, existsHtml) → المسار اللي بيتعامل بيه
// ============================================================================
function normalize(pth, existsHtml) {
  const p = String(pth == null ? '' : pth);
  if (p.length <= 1 || p.charAt(p.length - 1) !== '/') return p;
  const t = p.replace(/\/+$/, '');
  if (!t) return p;
  try { if (typeof existsHtml === 'function' && existsHtml(t.slice(1) + '.html')) return t; } catch (e) {}
  return p;
}
module.exports = { normalize };
