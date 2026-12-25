'use strict';
// fieldgate.js — بوابة صلاحية الحقل في prepare() (كانت مكتوبة جوه server.js:481)
//
// PORTAL-FAKE-SALES-ROLE: بوابة العميل كانت بتبعت { role:'sales' } عشان تعدّي بوابة
// الرول في prepare(). النتيجة إن الرول المزوّر هو اللي بيحدد الحقول القابلة للكتابة،
// والعميل بيتحسب «مبيعات» في التدقيق وإسناد المبيعات والتقارير.
//
// القاعدة الصح: القايمة الصريحة (allowFields) بتحمي، مش الرول. البوابة بتبعت رول
// المستخدم الحقيقي + أسماء الحقول المسموحة بالاسم. أي حقل مش في القايمة بيرجع
// لحكم الرول الأصلي — يعني مفيش توسيع صلاحية، بس مفيش انتحال شخصية كمان.
function canWriteField(f, u, def, existing, opts) {
  const allow = opts && Array.isArray(opts.allowFields) && opts.allowFields.includes(f.k);
  if (allow) return true;
  const roles = f.edit || (def && def.editDefault) || (existing ? (def && def.update) : (def && def.create)) || [];
  if (!roles.includes(u && u.role)) return false;
  if (f.not && f.not.includes(u && u.role)) return false;
  return true;
}
module.exports = { canWriteField };
