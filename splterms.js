'use strict';
// splterms.js — 2026-12-18 (بند ٤١٩): الشروط الخاصة تتطبع على البوليصة زي ما بتتطبع على عرض السعر.
// عرض السعر بيطبعها (public/app.js:5395) والبوليصة مكانتش بتعرفها خالص (صفر ذكر لـspecial_terms في bol.js).
function specialTermsRow(v) {
  const t = String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, 300);
  if (!t) return null;
  return ['شروط خاصة على الطلب', t];
}
module.exports = { specialTermsRow };
