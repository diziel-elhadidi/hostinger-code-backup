'use strict';
// ownershield.js — حماية حساب المالك (UJ-ADMIN-01 · قرار المالك 50786816)
// حساب المالك أعلى من الأدمن: مفيش حساب تاني يعدّله أو يعطّله أو يغيّر كلمة سره
// أو صلاحياته أو إيميله. الحارس ده مصدر واحد — server.js بيستدعيه على كل مسار
// بيمس حساب مستخدم (تعديل · إعادة ضبط 2FA · اعتماد إيميل جديد).
// UJ-ADMIN-01 (١ يناير ٢٠٢٧): كان الحارس دالة محلية جوه server.js — مسار «اعتماد إيميل»
// كان بيعدي من غيره، فأي أدمن يقدر يغيّر إيميل حساب المالك (ومنها استرجاع كلمة السر).
function isOwnerName(name) {
  try { return require('./backupx').ownerNames().includes(String(name || '').toLowerCase()); } catch (e) { return false; }
}
function shield(actor, target) {
  if (!target) return;
  if (!isOwnerName(target.username)) return;
  if (isOwnerName(actor && actor.username)) return;
  const e = new Error('حساب المالك أعلى من الأدمن: محدش غير المالك يعدّله أو يعطّله أو يغيّر كلمة سره أو صلاحياته');
  e.status = 403; e.code = 'OWNER_SHIELDED';
  throw e;
}
module.exports = { shield, isOwnerName };
