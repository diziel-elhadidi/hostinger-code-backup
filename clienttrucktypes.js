'use strict';
// ============================================================================
// clienttrucktypes.js — CLIENT-TRUCK-TYPES-SERVER-GUARD
// قرار محمد (رسالة 217223490): ٦ أنواع شاحنة ممنوعة على العميل في طلب جديد
// (صهريج · قلاب · سيارات · حاويات · فرداني · رأس).
// الواجهة بتخفيها (build/CLIENT-TRUCK-TYPES-HIDE) والسيرفر هنا بيرفضها برسالة 400 واضحة — مش 500.
// الحارس ده للإنشاء والتعديل بس. ممنوع تستخدمه في قراءة أو تصدير رحلة موجودة.
// ============================================================================
// TRUCK-TYPES-DINA-HIDE (قرار محمد ١ يناير ٢٠٢٧: «دينا تتشال»): دينا نوع عربية حقيقي (٥ طن) وموجود
//   في التاريخ، فبيتخفي عن اختيار العميل زي صهريج/قلاب/… — مش محذوف من الخدمة. RETIRED تحت للحاجات
//   اللي اتشالت من الخدمة خلاص (نقل ربع · ديل · ونش · أخرى).
const HIDDEN = ['صهريج', 'قلاب', 'سيارات', 'حاويات', 'فرداني', 'رأس', 'دينا'];
// TRUCK-TYPES-RETIRED-4 (قرار محمد ١ يناير ٢٠٢٧: «الاربعة يتحذفو انا بلغت بكدا»): الأربعة اللي
//   مالهاش سعر ولا مواصفة حمولة اتشالت من اختيار العميل نهائيًا — مش مخفي ولا مؤقت، **محذوف**.
//   وده متسق مع قراره القديم (١٧ ديسمبر): «شيل الفرداني والديل من خيارات التسعير».
//   الحذف على الاختيار الجديد بس: أي طلب/عقد/نقلة قديمة بنوع منهم لسه بتتقرا وتتعرض زي ما هي
//   (الحارس ده بيتنادى على الإنشاء والتعديل بس — مش على القراءة).
const RETIRED = ['نقل ربع', 'ديل', 'ونش / رافعة', 'أخرى'];
const BLOCKED = HIDDEN.concat(RETIRED);
// TRUCK-TYPES-ONE-SOURCE (٣١ ديسمبر ٢٠٢٦): الرسالة كانت بتسرد قايمة قديمة («ترلة ستارة · جوانب…»)
// غير قايمة محمد المعتمدة اللي meta بيعرضها للعميل ⇒ العميل يشوف «ستائر · جامبو · مبردة» ويترفض برسالة
// بتطلب أسماء تانية. المصدر الواحد = meta.DEFAULT_LISTS.truck_types.
const APPROVED_TRUCK_TYPES = (() => { try { const l = require('./meta').DEFAULT_LISTS.truck_types; return Array.isArray(l) && l.length ? l : []; } catch (e) { return []; } })();
const ALLOWED_HINT = 'المتاح: ' + (APPROVED_TRUCK_TYPES.length ? APPROVED_TRUCK_TYPES.join(' · ') : 'جامبو · مبردة · ستائر · جوانب · مسطح · كونتر صب · لوبيد');

function hiddenIn(v) {
  const s = String(v == null ? '' : v);
  if (!s.trim()) return null;
  return BLOCKED.find((w) => s.includes(w)) || null;
}

// bad = دالة البوابة اللي بترمي خطأ بحالة 400 (زي portal.js:951). بنمرّرها عشان الرسالة توصل للعميل زي ما هي.
function assertClientTruckType(v, bad) {
  const h = hiddenIn(v);
  if (!h) return true;
  const shown = String(v).trim().slice(0, 80);
  throw bad('نوع الشاحنة «' + shown + '» مش متاح في طلب جديد — النوع ده متوقف للعميل. ' + ALLOWED_HINT + '.');
}

// تنقية المصدر: القايمة اللي بتيجي للعميل في out.lists — الويب والتطبيق بياخدوها من هنا،
// فتنقيتها مرة واحدة بتقفل الاتنين (أمر main 2026-12-22).
function clientTruckTypes(list) {
  return (Array.isArray(list) ? list : []).filter((t) => !hiddenIn(t));
}
// جدول المواصفات (أوزان قانونية) بنفس المنطق — مفيش اسم نوع ممنوع يوصل للعميل من أي باب
function clientTruckSpecs(specs) {
  const src = (specs && typeof specs === 'object') ? specs : {};
  const out = {};
  for (const k of Object.keys(src)) if (!hiddenIn(k)) out[k] = src[k];
  return out;
}

module.exports = { HIDDEN, RETIRED, BLOCKED, ALLOWED_HINT, APPROVED_TRUCK_TYPES, hiddenIn, assertClientTruckType, clientTruckTypes, clientTruckSpecs };
