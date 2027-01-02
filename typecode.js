'use strict';
// typecode.js — نوع الشاحنة: كود قانوني + تسمية + مرادفات قديمة (قاعدة محمد ١٨ ديسمبر:
// «الترجمة ممنوع تغيّر قيمة مخزّنة» — المخزّن كود، والعرض مترجم).
// على برود المخزّن أسماء («تريلا» ×١٦٠ · «تريلا ستارة» ×٣) — والمقصود كود.
// الموديول ده بيحوّل أي صيغة (كود · تسمية القايمة · مرادف قديم) لكود واحد، من غير تخمين:
// «تريلا» لوحدها مبقتش «تريلا فرش» — ليها كود خاص trailer (نوع الجسم مش معروف)، والقرار لمحمد.
const LABELS = {
  curtain: 'تريلا ستارة',
  box: 'تريلا جوانب (صندوق)',
  flatbed: 'تريلا فرش (سطحة)',
  tipper: 'تريلا قلاب',
  reefer: 'تريلا مبردة',
  container: 'تريلا حاويات',
  lowbed: 'تريلا لوبد (معدات ثقيلة)',
  tanker: 'تريلا صهريج',
  carcarrier: 'تريلا سيارات (ناقلة)',
  quarter: 'نقل ربع',
  jumbo: 'جامبو',
  single: 'فرداني',
  head: 'رأس',
  daycab: 'ديل',
  crane: 'ونش / رافعة',
  other: 'أخرى',
  trailer: 'تريلا',   // نوع الجسم مش مسجّل — مفيش تحويل لتخمين
  jarar: 'جرار',   // TRUCK-TYPES-JARAR (قرار محمد ١ يناير ٢٠٢٧: «جرار يفضل»): كان في إعدادات برود
                   // من غير كود، فـcodeOf كان بيرجّع null والتسعير يرفضه ٤٠٠. بقى كود معروف.
};
// TRUCK-TYPE-I18N-PAIRS (١ يناير ٢٠٢٧ — قرار main): كل نوع له عربي وإنجليزي من نفس الكود.
//   «جرار» كان بيظهر عربي وسط واجهة إنجليزية، و«trailer» كان بيطلع كود خام. الاسم الإنجليزي
//   بيتبعت للعرض بس — القيمة المخزّنة والمقارنة تفضل العربي/الكود زي ما هي.
const LABELS_EN = {
  curtain: 'Curtain-side trailer',
  box: 'Box-body trailer',
  flatbed: 'Flatbed trailer',
  tipper: 'Tipper trailer',
  reefer: 'Refrigerated trailer',
  container: 'Container trailer',
  lowbed: 'Lowbed trailer',
  tanker: 'Tanker trailer',
  carcarrier: 'Car carrier',
  quarter: 'Quarter truck',
  jumbo: 'Jumbo',
  single: 'Single unit',
  head: 'Tractor head',
  daycab: 'Day cab',
  crane: 'Crane',
  other: 'Other',
  trailer: 'Trailer',
  pickup: 'Pickup truck',
  jarar: 'Tractor unit',
};
// أزواج {code, ar, en} لأي قايمة تسميات — العرض ياخد en، والقيمة تفضل ar
function pairs(labels) {
  const list = Array.isArray(labels) ? labels : Object.keys(LABELS).map((c) => LABELS[c]);
  const byAr = new Map(Object.keys(LABELS).map((c) => [LABELS[c], c]));
  return list.map((ar) => { const code = byAr.get(String(ar)) || null; return { code, ar: String(ar), en: (code && LABELS_EN[code]) || null }; });
}
const ALIASES = {
  'ترلة': 'trailer', 'تريلا': 'trailer', 'تريلا ستارة': 'curtain', 'ستارة': 'curtain',
  'تريلا جوانب (صندوق)': 'box', 'صندوق': 'box', 'تريلا فرش (سطحة)': 'flatbed', 'فرش': 'flatbed', 'سطحة': 'flatbed',
  'تريلا قلاب': 'tipper', 'قلاب': 'tipper', 'تريلا مبردة': 'reefer', 'مبردة': 'reefer',
  'تريلا حاويات': 'container', 'حاويات': 'container', 'تريلا لوبد (معدات ثقيلة)': 'lowbed', 'لوبد': 'lowbed',
  'تريلا صهريج': 'tanker', 'صهريج': 'tanker', 'تريلا سيارات (ناقلة)': 'carcarrier', 'ناقلة سيارات': 'carcarrier',
  'نقل ربع': 'quarter', 'جامبو': 'jumbo', 'فرداني': 'single', 'رأس': 'head', 'ديل': 'daycab',
  'ونش / رافعة': 'crane', 'ونش': 'crane', 'أخرى': 'other', 'اخري': 'other',
  'جرار': 'jarar', 'جرار (فرداني + مقطورة)': 'jarar',
  // TRUCK-TYPE-LIST (٢ يناير ٢٠٢٧): أسماء الجسم اللي الأسطول متسجل بيها فعليًا على القاعدة
  // (جوانب ٣ · مسطح ٢ · ستائر ٢) كانت بتترفض لأنها مش بتبدأ بـ«تريلا» ومش في الأكواد.
  // دي تطبيع لأسماء موجودة — مفيش نوع جديد ومفيش توسيع قايمة.
  // TRUCK-LIST-SEVEN (قرار محمد ١ يناير ٢٠٢٧ عبر main): القايمة المسعّرة بقت سبعة أسماء قصيرة،
  //   والمرادفات القديمة (تريلا/جرار/ترلة) تفضل داخلية بس — مش ظاهرة في اختيار العميل.
  'ستائر': 'curtain', 'جوانب': 'box', 'مسطح': 'flatbed', 'كونتر صب': 'container', 'لوبيد': 'lowbed',
};
const norm = (s) => String(s == null ? '' : s).trim().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').toLowerCase();

const CODE_SET = new Set(Object.keys(LABELS));
function codeOf(value) {
  const v = norm(value);
  if (!v) return null;
  if (CODE_SET.has(v)) return v;
  for (const k of Object.keys(ALIASES)) if (norm(k) === v) return ALIASES[k];
  // أي حاجة بتبدأ بـ«تريلا» = تريلا (زي «تريلا 18 متر») — نفس تسامح الكود القديم، بس صريح
  if (v.indexOf(norm('تريلا')) === 0) return 'trailer';
  return null;
}
function labelOf(value) { const c = codeOf(value); return c ? LABELS[c] : null; }
function isKnown(value) { return codeOf(value) !== null; }

module.exports = { LABELS, LABELS_EN, pairs, ALIASES, codeOf, labelOf, isKnown, norm };
