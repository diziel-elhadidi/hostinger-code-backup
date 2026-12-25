'use strict';
// statuses.js — GATES-KEYED-ON-FREE-TEXT (2026-12-25)
// المشكلة: بوابات أمنية وفلوس كانت بتقارن نص عربي حر مكتوب بالإيد في كل ملف
// (`=== 'ملغاة'` · `= 'معتمد'` · `<> 'نعم'` …). أي تعديل في نص واحد في مكان واحد بيفتح بوابة
// في مكان تاني من غير ما حد ياخد باله، ومفيش مكان واحد يقول «دي القيم المعتمدة».
//
// الحل: الثابت هنا **بياخد النص بالحرف** من قوايم meta.js (نفس مصدر الشاشات والفاليديشن)، فالقيمة
// المخزنة ما اتغيّرتش حرف واحد. لو النص اتغيّر في meta.js، MISMATCH بيمسك الفرق والتيست بيفشل
// بدل ما البوابة تفضل شغالة على نص قديم.
const M = require('./meta');
const MISMATCH = [];
function from(list, value, name) {
  const arr = Array.isArray(list) ? list : [];
  if (arr.indexOf(value) < 0) { MISMATCH.push({ name: name, value: value, list: arr.slice(0, 8) }); return value; }
  return arr[arr.indexOf(value)];
}
const F = M.FIXED || {};
const ST = {
  // has_custody · void — عمود «نعم/لا»
  YES: from(F.yes_no, 'نعم', 'YES'),
  // اعتماد السجل (review / approval) — من meta.FIXED.approval_status
  APPROVED: from(F.approval_status, 'معتمد', 'APPROVED'),
  REJECTED: from(F.approval_status, 'مرفوض', 'REJECTED'),
  // حالات الطلب — من meta.FIXED.offer_status
  OFFER_DRAFT: from(F.offer_status, 'مسودة', 'OFFER_DRAFT'),
  OFFER_REJECTED: from(F.offer_status, 'مرفوض', 'OFFER_REJECTED'),
  OFFER_CANCELED: from(F.offer_status, 'ملغي', 'OFFER_CANCELED'),
  // حالة الطرف/السواق — من meta.FIXED.party_status
  INACTIVE: from(F.party_status, 'غير نشط', 'INACTIVE'),
  // حالة التوكيل على العربية. **ملاحظة مهمة:** مفيش قايمة meta ليها — القيمة نص حر مخزّن في trucks.poa_state.
  // مش بتمر على from() لأن مفيش مصدر، فالثابت هنا بيسجّل الحقيقة القائمة بدل ما يزوّر مصدر مش موجود.
  POA_WAIT: 'مستني توكيل',
  POA_RAISED: 'توكيل مرفوع',
  // قرار العميل على العربية/التسوية. **ملاحظة:** مفيش قايمة meta ليه كمان — نص حر مخزّن.
  CLIENT_APPROVED: 'موافق',
  CLIENT_REJECTED: 'مرفوض',
  // حالات النقلة — كلها من meta.FIXED.op_status
  OP_IN_PROGRESS: from(F.op_status, 'جاري التنفيذ', 'OP_IN_PROGRESS'),
  OP_LOADED: from(F.op_status, 'تم التحميل', 'OP_LOADED'),
  OP_ON_WAY: from(F.op_status, 'في الطريق', 'OP_ON_WAY'),
  OP_DELIVERED: from(F.op_status, 'تم التسليم', 'OP_DELIVERED'),
  OP_FIN_CLOSED: from(F.op_status, 'مقفلة مالياً', 'OP_FIN_CLOSED'),
  OP_CANCELED: from(F.op_status, 'ملغاة', 'OP_CANCELED'),
  // أنواع القيود — meta.FIXED.ledger_types
  LEDGER_CLIENT_COLLECT: from(F.ledger_types, 'تحصيل من عميل', 'LEDGER_CLIENT_COLLECT'),
};
// مراحل النقلة المفتوحة (تُستخدم في بوابات «فيه رحلة مفتوحة؟») — من نفس القايمة
const OPEN_OP_STATUSES = [ST.OP_IN_PROGRESS, ST.OP_LOADED, ST.OP_ON_WAY];

module.exports = { ST, OPEN_OP_STATUSES, MISMATCH };
