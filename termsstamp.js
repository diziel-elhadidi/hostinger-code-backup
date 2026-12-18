'use strict';
// termsstamp.js — 2026-12-18 (بند ١٧٢): الإصدار وتاريخه في مكان واحد.
// المشكلة: server.js كان بيكتب terms_date، والقارئ (bol.js:122 و server.js:269) بيقرأ
// terms_version_date، فتاريخ الإصدار على البوليصة كان فاضي دايمًا.
// الحل: دالة واحدة بترجع المفاتيح التلاتة، وserver.js بيكتبها كلها.
function nextTermsStamp(prevVersion, today) {
  const n = (parseInt(prevVersion, 10) || 0) + 1;
  const d = String(today || '').trim() || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('termsstamp: التاريخ لازم YYYY-MM-DD');
  return { terms_version: String(n), terms_version_date: d, terms_date: d };
}
module.exports = { nextTermsStamp };
