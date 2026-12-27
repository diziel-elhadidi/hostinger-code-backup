'use strict';
// ============================================================================
// hazmat.js — HAZARDOUS-CLIENT-ONLY (قرار محمد ٢٧ ديسمبر ٢٠٢٦ · رسالة 276915021)
//   القرار: «ممنوع مواد خطرة» خالص. البند كان بيتحقق من العميل بس، والقرار إن المنع
//   يبقى على السيرفر لأي حد: عميل · وكيل · موظف · إدارة · API.
//   نقطة واحدة: server.js prepare() لكل كتابة على offers/operations — كل الأدوار بتعدي منها.
//   المطابقة على اسم/كود نوع البضاعة الخطرة المعرّف في cargo_types (HAZMAT · مواد خطرة · ADR)
//   وكمان على أي نص حر بيقول «مواد خطرة» صريحة.
// ============================================================================
const HAZ = [
  'hazmat', 'haz-mat', 'hazardous', 'adr', 'dangerous goods', 'dg',
  'مواد خطرة', 'مواد خطيره', 'خطر', 'كيميائي', 'متفجرات', 'قابل للاشتعال', 'مشع'
];
const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/[\u0640\s]+/g, ' ').trim();
// بيرجّع سبب الرفض (نص عربي) لو البضاعة خطرة، وإلا null
function hazardousReason(cargo) {
  const t = norm(cargo);
  if (!t) return null;
  for (const h of HAZ) { if (t === h || t.includes(h)) return 'مواد خطرة'; }
  return null;
}
function rejectIfHazardous(cargo) {
  const why = hazardousReason(cargo);
  if (!why) return null;
  const e = new Error('ممنوع نقل المواد الخطرة على المنصة (قرار الإدارة) — الطلب/النقلة مااتسجلتش. لو البضاعة مش خطرة اكتب نوعها الحقيقي.');
  e.status = 400; e.code = 'HAZMAT_BANNED';
  return e;
}
module.exports = { hazardousReason, rejectIfHazardous, HAZ };
