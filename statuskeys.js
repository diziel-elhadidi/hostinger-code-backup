'use strict';
// ============================================================================
// statuskeys.js — GATES-KEYED-ON-FREE-TEXT
// البوابات كانت بتقارن نص عربي حر بالحرف: `status === 'ملغاة'` · `=== 'غير نشط'` ·
// `=== 'موافق'` · `unit === 'طن'`. أي فرق حرف (ملغي/ملغى · مسافات · همزة · ة/ه)
// بيخلّي البوابة تفتح وهي المفروض مقفولة — يعني قرار أمني/مالي بيتحدد بتهجئة.
//
// الحل: تطبيع واحد للمقارنة (مش تغيير للقيمة المخزّنة) + مجموعات المفردات المقبولة،
// فالمقارنة على معنى القيمة مش على رسمها. القيمة في القاعدة تفضل زي ما هي.
// ============================================================================

function norm(v) {
  return String(v == null ? '' : v)
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')   // تشكيل وتطويل
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function oneOf(v, list) {
  const n = norm(v);
  if (!n) return false;
  return (list || []).some((x) => norm(x) === n);
}

const CANCELED = ['ملغاة', 'ملغى', 'ملغي', 'ملغيه', 'ملغات', 'canceled', 'cancelled', 'void'];
const INACTIVE = ['غير نشط', 'غير نشطة', 'غير مفعل', 'غير مفعّل', 'موقوف', 'inactive'];
const APPROVED = ['موافق', 'موافقة', 'موافق عليه', 'تمت الموافقة', 'معتمد', 'approved'];
const EXPIRED = ['منتهي', 'منتهية', 'منتهى', 'expired'];
const GENERAL = ['عام', 'general'];
const TON_UNIT = ['طن', 'بالوزن (طن)', 'ton', 'tons'];
const PENDING_POA = ['مستني توكيل', 'بانتظار توكيل', 'مستنى توكيل'];
const YES = ['نعم', 'yes', 'true', '1'];
// UJ-ORDER-20 (٣١ ديسمبر): «لا» كانت مرفوضة في مسار الطلب لأن الفاليديتور بينده isYes مرتين — محتاجين isNo.
const NO = ['لا', 'لأ', 'no', 'false', '0'];
const ACTIVE = ['نشط', 'نشطة', 'فعال', 'مفعل', 'مفعّل', 'active'];
const VALID_LICENCE = ['ساري', 'سارية', 'valid'];


// ---------- GATES: دالة التحويل الواحدة (بند 179 وما بعده) ----------
// الورقة بتطلب **دالة تحويل واحدة** في الملف ده: تستقبل المفتاح اللاتيني أو النص العربي القديم
// أو الإنجليزي، وترجّع { key, known }. أي حالة مش معروفة = known:false، والبوابات بتفشل مغلق.
const KEY_ALIASES = {
  draft: ['draft', 'مسودة'],
  submitted: ['submitted', 'مرسل', 'مُرسل', 'مقدم', 'جديد', 'ناقص بيانات'],   // UJ-PRICE-03 (١ يناير ٢٠٢٧): «ناقص بيانات» حالة طلب قبل التسعير — كانت مجهولة فالبوابة كانت تقفل التعديل والإلغاء عليها
  under_review: ['under_review', 'قيد المراجعة', 'تحت المراجعة', 'مراجعة', 'قيد التسعير', 'جاري التسعير', 'تحت التسعير', 'في التسعير'],   // 2026-12-31: «قيد التسعير» و«جاري التسعير» هما نفس معنى «تحت المراجعة» عند العميل — كانوا مفاتيح تانية (pricing) والبوابة ماكانتش تعرفها في التعديل
  priced: ['priced', 'مسعر', 'مُسعّر', 'تم التسعير', 'متسعر', 'متسعّر', 'مرسل للعميل', 'مُرسل للعميل', 'مرسل للعميل للسعر'],   // 2026-12-31: «مرسل للعميل» = اتسعّر واتبعث ⇒ مفتاح priced (البوابة بتقفل التعديل بـPENDING_PRICED)
  approved: ['approved', 'معتمد', 'موافق', 'موافقة', 'تم الاعتماد', 'تمت الموافقة', 'تم الاتفاق'],
  assigned: ['assigned', 'مسند', 'مُسند', 'تم الإسناد', 'رحلة مسندة'],
  in_progress: ['in_progress', 'جاري التنفيذ', 'قيد التنفيذ', 'شغالة', 'شغال'],
  loaded: ['loaded', 'تم التحميل', 'محمل', 'محملة'],
  on_way: ['on_way', 'في الطريق', 'بدأ التحرك', 'تحرك'],
  delivered: ['delivered', 'تم التسليم', 'مسلمة', 'مسلّمة', 'تم التسليم للعميل'],
  closed: ['closed', 'مقفلة مالياً', 'مقفولة مالياً', 'مقفول', 'مغلقة', 'منتهية'],
  cancelled: ['cancelled', 'canceled', 'ملغاة', 'ملغي', 'ملغى', 'ملغيه', 'ملغات', 'void', 'باطلة'],
  // ٢٨ ديسمبر ٢٠٢٦ (UJ-CLIENT-15 / إلغاء العميل): «قيد التسعير» و«مرسل للعميل» و«تفاوض» كانت
  // في قائمة حالات العرض (meta.offer_status) ومش في خريطة المفاتيح ⇒ resolveStatusKey بيرجّع
  // known:false ⇒ مسار إلغاء الطلب بيرمي ٤٠٩ «حالة الطلب غير معروفة». المفاتيح اتضافت هنا.
  pricing: ['pricing'],   // 2026-12-31: النصوص العربية اتنقلت لـunder_review — مفتاح واحد للمعنى الواحد
  sent_to_client: ['sent_to_client'],   // 2026-12-31: النص العربي اتنقل لـpriced
  negotiating: ['negotiating', 'تفاوض', 'قيد التفاوض', 'تفاوض مع العميل'],
  rejected: ['rejected', 'مرفوض', 'مرفوضة'],
  open: ['open', 'مفتوحة', 'مفتوح'],
  withdrawn: ['انسحب المالك', 'سحب المالك', 'withdrawn'],   // WITHDRAWN-KEY: مفتاح واحد بدل ٤ مقارنات نص في الشاشة
  pending: ['pending', 'معلق', 'معلقة', 'في الانتظار', 'بانتظار الموافقة'],
};
const KEY_LOOKUP = (() => {
  const m = new Map();
  for (const k of Object.keys(KEY_ALIASES)) for (const a of KEY_ALIASES[k]) { const n = norm(a); if (n && !m.has(n)) m.set(n, k); }
  return m;
})();
function resolveStatusKey(raw) {
  const n = norm(raw);
  if (!n) return { key: null, known: false, raw: String(raw == null ? '' : raw) };
  const k = KEY_LOOKUP.get(n) || null;
  return { key: k, known: !!k, raw: String(raw == null ? '' : raw) };
}
// WITHDRAWN-KEY (١ يناير ٢٠٢٧): «انسحب المالك» كانت بتتقارن كنص في ٤ مواضع بالواجهة —
//   مفتاح واحد للمعنى، وأي صيغة تانية تتضاف هنا مش في الشاشة.
const WITHDRAWN = ['انسحب المالك', 'سحب المالك', 'withdrawn'];
const keyOf = (raw) => resolveStatusKey(raw).key;

module.exports = {
  norm, oneOf, resolveStatusKey, keyOf, KEY_ALIASES,
  isCanceled: (v) => oneOf(v, CANCELED),
  isInactive: (v) => oneOf(v, INACTIVE),
  isApproved: (v) => oneOf(v, APPROVED),
  isWithdrawn: (v) => oneOf(v, WITHDRAWN),
  isExpired: (v) => oneOf(v, EXPIRED),
  isGeneral: (v) => oneOf(v, GENERAL),
  isTonUnit: (v) => oneOf(v, TON_UNIT),
  isPendingPoa: (v) => oneOf(v, PENDING_POA),
  isYes: (v) => oneOf(v, YES),
  isNo: (v) => oneOf(v, NO),
  isActive: (v) => oneOf(v, ACTIVE),
  isValidLicence: (v) => oneOf(v, VALID_LICENCE),
  LISTS: { CANCELED, INACTIVE, APPROVED, EXPIRED, GENERAL, TON_UNIT, PENDING_POA, YES, NO, ACTIVE, VALID_LICENCE, WITHDRAWN }
};
