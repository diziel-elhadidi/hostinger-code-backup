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
// 2026-12-21 (قرار محمد): الحذف التلقائي مقفول دايمًا — أرشفة نعم، حذف لأ.
// الحذف اليدوي بس: المالك + سبب مكتوب (١٠ حروف على الأقل) + نسخة احتياطية ناجحة في آخر ٢٤ ساعة. وكل محاولة متسجلة.
const REASON_MIN = 10;
function freshBackup(hours) {
  try {
    const st = require('./backupx').status();
    const cut = Date.now() - (hours || 24) * 3600 * 1000;
    return (st.log || []).some((r) => r && r.ok && new Date(r.ts).getTime() >= cut);
  } catch (e) { return false; }
}
function manualAllowed(o) {
  const x = o || {};
  let owner = false;
  try { owner = require('./itperms').isOwner(x.actor); } catch (e) { owner = false; }
  const why = [];
  if (!owner) why.push('مش المالك');
  if (String(x.reason == null ? '' : x.reason).trim().length < REASON_MIN) why.push('سبب مكتوب ' + REASON_MIN + ' حرف على الأقل');
  const bk = x.backup_ok === undefined ? freshBackup(24) : !!x.backup_ok;
  if (!bk) why.push('مفيش نسخة احتياطية ناجحة في آخر ٢٤ ساعة');
  const ok = why.length === 0;
  try { require('./db').audit((x.actor && x.actor.username) || 'system', ok ? 'retention_manual_allowed' : 'retention_manual_denied', 'retention', 'run', { ok: ok, why: why, reason: String(x.reason == null ? '' : x.reason).slice(0, 200) }); } catch (e) { }
  return { ok: ok, why: why };
}
module.exports = { enforceOn, summarize, RULE_NAMES, manualAllowed, freshBackup, REASON_MIN };
