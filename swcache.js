'use strict';
// ============================================================================
// PROD-STATIC-BYPASS-SW-INDEX (2026-12-22)
// العيب القديم: اسم كاش عامل الخدمة كان بيتحدد في server.js بـ
//   .replace(/ops-shell-[a-z0-9]+/, 'ops-shell-' + (assetV() || 'dev'))
// والسورس مكتوب  'ops-shell-' + (...)  — بعد الشرطة علامة اقتباس، فالريجيكس عمره ما طابق
// حاجة، واسم الكاش فضل ثابت ('824177') مهما اتنشر. وزاد إن public/sw.js كان بيتخدم من
// الديسك قبل ما الطلب يوصل لـNode، فحتى الاستبدال المعطوب ماكانش بيشتغل.
// النتيجة: أي عميل عنده service worker قديم ماكانش بياخد تحديث.
// الحل: الملف اتنقل لـtemplates/sw.js والاسم بيتحسب من محتواه — تغيير أي بايت = اسم جديد.
// ============================================================================
const crypto = require('node:crypto');

const PLACEHOLDER = /ops-shell-[A-Za-z0-9_-]{1,24}/;

function version(src) {
  return crypto.createHash('sha256').update(String(src == null ? '' : src), 'utf8').digest('hex').slice(0, 10);
}

function render(src) {
  const s = String(src == null ? '' : src);
  return s.replace(PLACEHOLDER, 'ops-shell-' + version(s));
}

module.exports = { render, version };
