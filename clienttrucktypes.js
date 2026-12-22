'use strict';
// ============================================================================
// clienttrucktypes.js — CLIENT-TRUCK-TYPES-SERVER-GUARD
// قرار محمد (رسالة 217223490): ٦ أنواع شاحنة ممنوعة على العميل في طلب جديد
// (صهريج · قلاب · سيارات · حاويات · فرداني · رأس).
// الواجهة بتخفيها (build/CLIENT-TRUCK-TYPES-HIDE) والسيرفر هنا بيرفضها برسالة 400 واضحة — مش 500.
// الحارس ده للإنشاء والتعديل بس. ممنوع تستخدمه في قراءة أو تصدير رحلة موجودة.
// ============================================================================
const HIDDEN = ['صهريج', 'قلاب', 'سيارات', 'حاويات', 'فرداني', 'رأس'];
const ALLOWED_HINT = 'المتاح: ترلة (ستارة · جوانب · فرش · مبردة · لوبد) · نقل ربع · جامبو · ديل · ونش / رافعة';

function hiddenIn(v) {
  const s = String(v == null ? '' : v);
  if (!s.trim()) return null;
  return HIDDEN.find((w) => s.includes(w)) || null;
}

// bad = دالة البوابة اللي بترمي خطأ بحالة 400 (زي portal.js:951). بنمرّرها عشان الرسالة توصل للعميل زي ما هي.
function assertClientTruckType(v, bad) {
  const h = hiddenIn(v);
  if (!h) return true;
  const shown = String(v).trim().slice(0, 80);
  throw bad('نوع الشاحنة «' + shown + '» مش متاح في طلب جديد — النوع ده متوقف للعميل. ' + ALLOWED_HINT + '.');
}

module.exports = { HIDDEN, ALLOWED_HINT, hiddenIn, assertClientTruckType };
