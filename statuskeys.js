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

module.exports = {
  norm, oneOf,
  isCanceled: (v) => oneOf(v, CANCELED),
  isInactive: (v) => oneOf(v, INACTIVE),
  isApproved: (v) => oneOf(v, APPROVED),
  isExpired: (v) => oneOf(v, EXPIRED),
  isGeneral: (v) => oneOf(v, GENERAL),
  isTonUnit: (v) => oneOf(v, TON_UNIT),
  isPendingPoa: (v) => oneOf(v, PENDING_POA),
  LISTS: { CANCELED, INACTIVE, APPROVED, EXPIRED, GENERAL, TON_UNIT, PENDING_POA }
};
