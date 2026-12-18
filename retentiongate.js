'use strict';
// retentiongate.js — مفتاح تنفيذ الحذف لقواعد الاحتفاظ (بند ٤٩٠).
// الافتراضي مقفول: الوظيفة الليلية بتعدّ وتقول بس، من غير أي حذف.
// الحذف بيشتغل بس لو الإعداد retention_enforce = 'on' — قرار محمد، مش افتراضي.
const ON = new Set(['on', 'true', '1', 'enforce', 'yes']);
function enforceOn(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const v = String(s.retention_enforce == null ? '' : s.retention_enforce).trim().toLowerCase();
  return ON.has(v);
}
// سطر لكل قاعدة — ده اللي بيتسجل في audit وبيتبص عليه قبل فتح المفتاح
const RULE_NAMES = {
  accounts: 'بيانات حساب ٣٠ يوم بعد الإغلاق',
  persons: 'صفوف أشخاص بلا حساب ولا سجل مالي',
  docs: 'مستندات تحقق ١٢ شهر بعد الإغلاق',
  signups: 'طلبات ناقصة/مرفوضة ٩٠ يوم',
  corr: 'مراسلات ٢٤ شهر',
};
function summarize(counts) {
  const c = counts && typeof counts === 'object' ? counts : {};
  const out = [];
  for (const k of Object.keys(RULE_NAMES)) {
    if (c[k] == null) continue;
    const v = c[k];
    const n = typeof v === 'number' ? v : (Array.isArray(v) ? v.length : 0);
    out.push(RULE_NAMES[k] + ': ' + n);
  }
  return out;
}
module.exports = { enforceOn, summarize, RULE_NAMES };
