'use strict';
// attachkinds.js — تطبيع نوع المرفق ومقارنة المستندات المطلوبة بالمرفوع.
// ملف مستقل من غير أي تبعية على قاعدة البيانات أو السيرفر، عشان الرفع (uploads.js)
// والاعتماد (approve.js) والاختبارات يستخدموا نفس المصدر بالحرف.
//
// INFRA-ENFORCE-CONFLICT: قبل كده approve.js كان بيدور على «ترخيص» بينما الرفع بيخزّن
// «رخصة عربية»، فالشرط ما كانش يتحققش أبدًا.
const CANON = {
  'رخصة العربية': 'رخصة عربية', 'رخصة عربية': 'رخصة عربية',
  'رخصة القيادة': 'رخصة قيادة', 'رخصة قيادة': 'رخصة قيادة',
  'رخصة المقطورة': 'رخصة مقطورة', 'رخصة مقطورة': 'رخصة مقطورة',
  'صورة الرقم القومي': 'بطاقة الرقم القومي', 'الرقم القومي': 'بطاقة الرقم القومي', 'بطاقة الرقم القومي': 'بطاقة الرقم القومي',
  'ترخيص': 'رخصة عربية',
};

function canonKind(kind, allowed) {
  const raw = String(kind == null ? '' : kind).trim();
  const k = CANON[raw] || raw;
  if (!allowed || !allowed.length) return k;
  return allowed.includes(k) ? k : null;
}

// الناقص = المطلوب بعد التطبيع ناقص المرفوع بعد التطبيع
function missingDocs(needRaw, haveRaw) {
  const need = [...new Set((needRaw || []).map((k) => canonKind(k, null) || String(k)))];
  const have = new Set((haveRaw || []).map((k) => canonKind(k, null) || String(k)));
  return need.filter((k) => !have.has(k));
}

module.exports = { CANON, canonKind, missingDocs };
