'use strict';
// terms.js — قيمة واحدة لكل مصطلح من مصطلحات الشغل اللي **مش في `meta.FIXED`**.
//
// ليه ملف تاني غير `statuses.js`؟ `statuses.js` بياخد قيمه من قوايم `meta.js` وبيبلّغ
// MISMATCH لو النص مش في القايمة. القيم هنا مش في `meta` أصلًا (حالات عروض الموردين،
// دعوات السواق، وسايل الدفع…) — وأمر main ٢٨ ديسمبر: **ممنوع نزوّد قوايم `meta.FIXED`**،
// لأنها بتتحكم في اختيارات الشاشات، وأي إضافة فيها بتغيّر شاشة، مش بتنضّف كود.
//
// القاعدة: النص بيتكتب هنا **مرة واحدة**، وكل مقارنة في الكود بتقرا من هنا. `pick()`
// بتفضّل قيمة `meta.FIXED` لو المصطلح اتضاف للقايمة بعدين، فمفيش نسختين تختلفوا.
const M = require('./meta');
const F = M.FIXED || {};
function pick(listName, value) {
  const l = listName ? F[listName] : null;
  if (Array.isArray(l) && l.indexOf(value) >= 0) return l[l.indexOf(value)];
  return value;
}
const T = {
  // حالة عرض المورد / الدعوة
  QUOTE_ACCEPTED: pick(null, 'مقبول'),
  PENDING_REPLY: pick(null, 'بانتظار الرد'),
  // الطلب/النقلة الناقصة بيانات
  OP_INCOMPLETE: pick(null, 'ناقص بيانات'),
  // مطلوب (تصريح مطلوب · خانة مطلوبة)
  REQUESTED: pick(null, 'مطلوب'),
  // موعد محدد للتحميل (حجز ميعاد) مقابل «حالًا»
  PICKUP_SCHEDULED: pick(null, 'حجز ميعاد'),
  // وسيلة دفع
  PAY_CHEQUE: pick(null, 'شيك'),
  // حالة مطالبة/دفعة بوليصة
  BOL_PAID: pick(null, 'مدفوعة'),
  // جمهور المهمة
  AUDIENCE_PARTNER: pick(null, 'شريك'),
  // حالة البلاغ المفتوح — في meta.FIXED.incident_status
  INCIDENT_OPEN: pick('incident_status', 'مفتوح'),
  // نوع المرفق
  ATTACH_OFFER_DOCS: pick(null, 'مرفقات الطلب'),
  ATTACH_PHOTO: pick(null, 'صورة'),
  ATTACH_POA: pick('attach_kinds', 'التوكيل'),
  // عمود داخلي (internal) — «لا»
  NO: pick(null, 'لا'),
  // حالة طلب حذف الحساب
  DELREQ_NEW: pick(null, 'جديد'),
  DELREQ_QUEUED: pick(null, 'بانتظار التنفيذ'),
  // حالة اعتماد النقلة (بانتظار الاعتماد)
  OP_AWAIT_APPROVAL: pick(null, 'بانتظار الاعتماد'),
  // العملة الافتراضية
  CUR_EGP: pick(null, 'جنيه'),
  // حالة خطة النقل/التسعير
  PRICED: pick(null, 'متسعّر'),
  DELETED: pick(null, 'حذف'),
  QUOTE_CANCELED: pick(null, 'ملغى'),
  QUOTE_EXCUSED: pick(null, 'اعتذر'),
  QUOTE_UNPICKED: pick(null, 'غير مختار'),
  // بادئة أنواع العملاء في party_types («عميل مباشر» / «عميل باطن»)
  CLIENT_PREFIX: pick(null, 'عميل'),
  // نوع نقل حاويات
  CONTAINERS: pick(null, 'حاويات'),
  // علامة صف تجريبي في نص حر
  TEST_MARK: pick(null, '[اختبار'),
  // قيمة احتياطية في قوايم حرة
  OTHER: pick(null, 'أخرى'),
  // جسم الحاوية الافتراضي في قايمة أنواع الجسم
  BODY_OPEN: pick(null, 'مفتوحة'),
};
// المصطلحات اللي لسه مش في meta.FIXED — لو اتضافت هناك، pick() بياخد قيمة meta تلقائيًا.
const PENDING_META = [
  'QUOTE_ACCEPTED', 'PENDING_REPLY', 'OP_INCOMPLETE', 'REQUESTED', 'PICKUP_SCHEDULED',
  'PAY_CHEQUE', 'BOL_PAID', 'AUDIENCE_PARTNER', 'ATTACH_OFFER_DOCS', 'ATTACH_PHOTO',
  'NO', 'QUOTE_CANCELED', 'QUOTE_EXCUSED', 'CLIENT_PREFIX', 'CONTAINERS', 'TEST_MARK', 'OTHER', 'BODY_OPEN', 'QUOTE_UNPICKED', 'DELREQ_NEW', 'DELREQ_QUEUED', 'OP_AWAIT_APPROVAL', 'CUR_EGP', 'PRICED', 'DELETED',
];
module.exports = { T, TERMS: T, pick, PENDING_META };
