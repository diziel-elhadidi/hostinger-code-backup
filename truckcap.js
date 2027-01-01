'use strict';
// H11 (قرار main 2026-12-16): مصدر واحد لحمولة نوع العربية (payload بالطن).
// المصادر: جامبو 8 (قرار محمد) · فرداني 25/33 (قرار محمد) · تريلا 30 (TRUCK_MIN_TONS_DEFAULT) · دينا 5 (max_load_kg 5000 في truck_type_specs).
// الأنواع غير المسعّرة (رأس · نقل ربع · أي نوع غير معروف) ترجع null — والنداء يرفض، لا 30 كـfallback.
// TYPECODE (قرار main ٢٢ ديسمبر ٢٠٢٦): الحمل بيتحدد بالكود مش بمطابقة نص جزئية.
// typecode.js بيحوّل أي صيغة (تسمية القايمة · مرادف قديم زي «تريلا»/«ترلة» · كود) لكود واحد.
// الأرقام زي ما هي بالظبط — والأرقام القديمة بتتحقق منها test/uj-typecode.test.js للمطابقة.
const TC = require('./typecode');
// jarar (جرار) = 30 طن — TRUCK-TYPES-JARAR (قرار محمد ١ يناير ٢٠٢٧): افتراضي من main زي عيلة التريلا، ومحمد يراجعه.
const TON_BY_CODE = { jumbo: 8, trailer: 30, curtain: 30, box: 30, flatbed: 30, tipper: 30, reefer: 30, container: 30, lowbed: 30, tanker: 30, carcarrier: 30, pickup: 5, jarar: 30 };
const INDIVIDUAL_TON = { 2: 25, 3: 33 };
// 2027-01-01 (TRUCK-TYPE-MAP-MATCHES-PRICING): daycab («ديل») كان كود معروف ومعروض في قايمة
//   الشاشة، ومش في الجدول ومش في غير المسعّر ⇒ capacityTon بيرجّع null بصمت والتسعير ٠.
//   السلوك ما اتغيّرش (كان null وفضل null) — الإعلان بقى صريح زي باقي الأنواع غير المسعّرة.
//   **سؤال منتج مفتوح لمحمد**: «ديل» يتسعّر زي الرأس/التريلا (٣٠ طن) ولا يفضل غير مسعّر؟
const UNPRICED_CODES = ['head', 'quarter', 'crane', 'other', 'daycab'];
const PAYLOAD_TON = { 'جامبو': 8, 'تريلا': 30, 'ترلة': 30, 'دينا': 5 };   // للتوافق مع اللي بيستوردها
const UNPRICED = ['رأس', 'نقل ربع', 'ونش', 'أخرى'];
const norm = TC.norm;

function capacityTon(truckType, opts) {
  const raw = String(truckType == null ? '' : truckType).trim();
  if (!raw) return null;
  const code = TC.codeOf(raw);
  if (!code) return null;                       // نوع غير معروف = null — مفيش 30 كـfallback (زي الأول)
  if (UNPRICED_CODES.indexOf(code) >= 0) return null;
  if (code === 'single') {
    const ax = Number(opts && opts.axles) || 0;
    return INDIVIDUAL_TON[ax] || INDIVIDUAL_TON[2];
  }
  return Object.prototype.hasOwnProperty.call(TON_BY_CODE, code) ? TON_BY_CODE[code] : null;
}

function ratedOf(truckRow) {
  const n = Number(truckRow && truckRow.rated_capacity_ton);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

module.exports = { capacityTon, ratedOf, PAYLOAD_TON, INDIVIDUAL_TON, UNPRICED, UNPRICED_CODES, norm };
