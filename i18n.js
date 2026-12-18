'use strict';
// 2026-12-14 (طلب محمد عبر Main): كل قايمة في /api/public ترجع كمان <name>_i18n بنفس الترتيب — {code, ar, en}.
// الكود ثابت إنجليزي، والـen ترجمة مهنية. القايمة الأصلية بتفضل زي ما هي (إضافة مش استبدال) عشان التطبيقات القديمة.
const T = {
  trip_types: {
    'نقل محلي': ['LOCAL', 'Local haul'],
    'نقل دولي': ['INTL', 'International haul'],
    'نقل متعدد': ['MULTI', 'Multi-stop haul'],
    'نقل حاويات': ['CONTAINERS', 'Container haul'],
  },
  cargo_kinds: {
    'جاف': ['DRY', 'Dry'],
    'مبرد': ['CHILLED', 'Chilled'],
    'مجمد': ['FROZEN', 'Frozen'],
  },
  cargo_types: {
    'مواد غذائية جافة': ['DRYFOOD', 'Dry foodstuffs'],
    'مواد غذائية مبردة': ['CHILLED', 'Chilled food'],
    'مواد غذائية مجمدة': ['FROZEN', 'Frozen food'],
    'مشروبات': ['BEVERAGES', 'Beverages'],
    'مواد بناء': ['CONSTRUCTION', 'Construction materials'],
    'أسمنت وكلنكر': ['CEMENT', 'Cement & clinker'],
    'بضائع سائبة': ['BULK', 'Bulk cargo'],
    'حديد وصلب': ['STEEL', 'Steel'],
    'كيماويات سائلة': ['LIQUIDCHEM', 'Liquid chemicals'],
    'زيوت وشحوم': ['OILS', 'Oils & lubricants'],
    'أسمدة': ['FERTILIZER', 'Fertilizers'],
    'معدات ثقيلة': ['HEAVY', 'Heavy equipment'],
    'سيارات': ['VEHICLES', 'Vehicles'],
    'أعلاف': ['FEED', 'Animal feed'],
    'منسوجات': ['TEXTILES', 'Textiles'],
    'أجهزة كهربائية': ['ELECTRONICS', 'Electronics'],
    'أخشاب': ['TIMBER', 'Timber'],
    'رخام وجرانيت': ['MARBLE', 'Marble & granite'],
    'مواد خطرة': ['HAZMAT', 'Hazardous (ADR)'],
    'بضائع عامة': ['GENERAL', 'General cargo'],
    'حديد ومعادن': ['STEEL_METALS', 'Steel & metals'],
    'أسمنت ومواد بناء': ['CEMENT_BUILDING', 'Cement & building materials'],
    'أجولة ورمل وزلط': ['BAGS_SAND_GRAVEL', 'Bags, sand & gravel'],
    'أغذية ومشروبات': ['FOOD_BEVERAGE', 'Food & beverages'],
    'أدوية ومستلزمات طبية': ['PHARMA_MEDICAL', 'Pharmaceuticals & medical supplies'],
    'أسمدة ومحاصيل': ['FERTILIZER_CROPS', 'Fertilizers & crops'],
    'أجهزة ومعدات': ['EQUIPMENT_DEVICES', 'Equipment & machinery'],
    'موبيليا وأخشاب': ['FURNITURE_TIMBER', 'Furniture & timber'],
    'ورق وكرتون': ['PAPER_CARTON', 'Paper & cardboard'],
    'بلاستيك وخامات': ['PLASTICS_RAW', 'Plastics & raw materials'],
    'حاويات': ['CONTAINERS', 'Containers'],
    'بطاطس': ['POTATOES', 'Potatoes'],
    'أخرى': ['OTHER', 'Other'],
  },
  permit_options: {
    'مفيش تصاريح': ['NONE', 'No permits required'],
    'مطلوب تصريح نقل': ['TRANSPORT', 'Transport permit required'],
    'مطلوب تصريح ميناء': ['PORT', 'Port permit required'],
    'مطلوب تصريح مصنع': ['FACTORY', 'Factory permit required'],
  },
  qty_units: {
    'طن': ['TON', 'Ton'],
    'متر مكعب': ['CBM', 'Cubic metre'],
    'متر طولي': ['LNM', 'Linear metre'],
    'عدد': ['PCS', 'Piece'],
    'كيلو': ['KG', 'Kilogram'],
  },
  pay_methods: {
    'كاش': ['CASH', 'Cash'],
    'تحويل بنكي': ['BANK', 'Bank transfer'],
    'إنستاباي': ['INSTAPAY', 'InstaPay'],
    'محفظة إيزي كاش': ['EASYCASH', 'EasyCash wallet'],
    'شيك': ['CHEQUE', 'Cheque'],
    'نقدي': ['CASH', 'Cash'],
    'محفظة إلكترونية': ['EWALLET', 'E-wallet'],
    'فودافون كاش': ['VODAFONE_CASH', 'Vodafone Cash'],
    'مقاصة': ['OFFSET', 'Offset'],
  },
  pay_terms: {
    'فوري': ['IMMEDIATE', 'Due immediately'],
    'بعد التفريغ': ['ON_DELIVERY', 'Due on delivery'],
    'آجل بعدد أيام': ['CREDIT', 'Credit terms'],
  },
  truck_types: {
    'تريلا ستارة': ['CURTAIN', 'Curtain-side trailer'],
    'تريلا جوانب (صندوق)': ['BOX', 'Box trailer'],
    'تريلا فرش (سطحة)': ['FLATBED', 'Flatbed trailer'],
    'تريلا قلاب': ['DUMP', 'Tipper trailer'],
    'تريلا مبردة': ['REEFER', 'Refrigerated trailer'],
    'تريلا حاويات': ['CONTAINER', 'Container trailer'],
    'تريلا لوبد (معدات ثقيلة)': ['LOWBED', 'Lowbed (heavy equipment)'],
    'تريلا صهريج': ['TANKER', 'Tanker trailer'],
    'تريلا سيارات (ناقلة)': ['CAR_CARRIER', 'Car carrier'],
    'دينا': ['DINA', 'Dina light truck'],
    'نقل ربع': ['QUARTER', 'Quarter truck'],
    'جامبو': ['JUMBO', 'Jumbo truck'],
    'ونش / رافعة': ['CRANE', 'Crane'],
    'أخرى': ['OTHER', 'Other'],
  },
  countries: {
    'مصر': ['EG', 'Egypt'], 'ليبيا': ['LY', 'Libya'], 'السودان': ['SD', 'Sudan'], 'جنوب السودان': ['SS', 'South Sudan'],
    'الأردن': ['JO', 'Jordan'], 'فلسطين': ['PS', 'Palestine'], 'لبنان': ['LB', 'Lebanon'], 'سوريا': ['SY', 'Syria'],
    'العراق': ['IQ', 'Iraq'], 'السعودية': ['SA', 'Saudi Arabia'], 'الكويت': ['KW', 'Kuwait'], 'البحرين': ['BH', 'Bahrain'],
    'قطر': ['QA', 'Qatar'], 'الإمارات': ['AE', 'United Arab Emirates'], 'عُمان': ['OM', 'Oman'], 'اليمن': ['YE', 'Yemen'],
    'المغرب': ['MA', 'Morocco'], 'الجزائر': ['DZ', 'Algeria'], 'تونس': ['TN', 'Tunisia'], 'موريتانيا': ['MR', 'Mauritania'],
    'تركيا': ['TR', 'Türkiye'], 'قبرص': ['CY', 'Cyprus'], 'اليونان': ['GR', 'Greece'], 'إريتريا': ['ER', 'Eritrea'],
    'جيبوتي': ['DJ', 'Djibouti'], 'الصومال': ['SO', 'Somalia'], 'إثيوبيا': ['ET', 'Ethiopia'], 'تشاد': ['TD', 'Chad'],
  },
  crossings: {
    'رفح': ['RAFAH', 'Rafah crossing'],
    'السلوم': ['SALLUM', 'Sallum crossing'],
    'طابا': ['TABA', 'Taba crossing'],
    'أرقين': ['ARQEEN', 'Arqeen crossing'],
  },
  weight_ranges: {
    'لحد 5 طن': ['UP_TO_5', 'Up to 5 t'],
    'من 5 لـ 10 طن': ['FROM_5_TO_10', '5–10 t'],
    'من 10 لـ 15 طن': ['FROM_10_TO_15', '10–15 t'],
    'من 15 لـ 20 طن': ['FROM_15_TO_20', '15–20 t'],
    'من 20 لـ 25 طن': ['FROM_20_TO_25', '20–25 t'],
    'من 25 لـ 30 طن': ['FROM_25_TO_30', '25–30 t'],
    'أكتر من 30 طن': ['OVER_30', 'Over 30 t'],
  },
};

// حالات الطلب/النقلة اللي السيرفر بيحسبها
const STATES = {
  'مسودة': ['DRAFT', 'Draft'],
  'ناقص بيانات': ['INCOMPLETE', 'Missing details'],
  'جاري التسعير': ['PRICING', 'Being priced'],
  'تم إرسال عرض السعر': ['QUOTED', 'Quote sent'],
  'تم الاتفاق': ['AGREED', 'Agreed'],
  'بانتظار موافقة الشركة': ['PENDING_APPROVAL', 'Awaiting company approval'],
  'مرفوض': ['REJECTED', 'Rejected'],
  'ملغي': ['CANCELLED', 'Cancelled'],
  'جديد': ['NEW', 'New'],
  'جاري التنفيذ': ['IN_PROGRESS', 'In progress'],
  'تم التسليم': ['DELIVERED', 'Delivered'],
  'منتهية': ['CLOSED', 'Closed'],
  'ملغاة': ['CANCELLED', 'Cancelled'],
  // مراحل الرحلة (١٥) والمراحل اللي العميل بيشوفها (١٠)
  'طلب': ['STAGE_REQUEST', 'Request'],
  'مراجعة الطلب': ['STAGE_REVIEW', 'Request review'],
  'قبول': ['STAGE_ACCEPT', 'Acceptance'],
  'إسناد العربية والسواق': ['STAGE_ASSIGN', 'Truck & driver assignment'],
  'تحرك للتحميل': ['STAGE_HEADING_LOAD', 'Heading to pickup'],
  'في الطريق للتحميل': ['STAGE_ENROUTE_LOAD', 'En route to pickup'],
  'وصول للتحميل': ['STAGE_AT_LOAD', 'Arrived at pickup'],
  'تم التحميل': ['STAGE_LOADED', 'Loaded'],
  'عهدة': ['STAGE_CUSTODY', 'Custody'],
  'تحرك للتسليم': ['STAGE_HEADING_DELIVER', 'Heading to delivery'],
  'في الطريق': ['STAGE_IN_TRANSIT', 'In transit'],
  'وصول للتسليم': ['STAGE_AT_DELIVER', 'Arrived at delivery'],
  'تم التسليم': ['STAGE_DELIVERED', 'Delivered'],
  'تحصيل': ['STAGE_COLLECTION', 'Collection'],
  'انتهاء': ['STAGE_CLOSED', 'Closed'],
};

// صلاحيات الموظفين
const PERMS = {
  owner: ['OWNER', 'Authorised person: adds the company staff and sets their permissions'],
  accounts: ['ACCOUNTS', 'See accounts and prices'],
  driver_phone: ['DRIVER_PHONE', 'See the driver phone during the trip'],
  map: ['MAP', 'See the truck location on the map during the trip'],
  request: ['REQUEST', 'Create a transport request'],
  approve_truck: ['APPROVE_TRUCK', 'Approve or reject the proposed truck'],
  fleet: ['FLEET', 'Add trucks and drivers'],
  quote: ['QUOTE', 'Respond to quote requests'],
  offers: ['OFFERS', 'Choose the price offer on a request (accept or reject)'],
  trusted: ['TRUSTED', 'Trusted client: may request credit or instalments'],
  fuel_wallet: ['FUEL_WALLET', 'Fuel wallet: top up and see the balance'],
};

function pair(map, value) {
  const v = String(value == null ? '' : value).trim();
  const hit = map[v];
  if (hit) return { code: hit[0], ar: v, en: hit[1] };
  return { code: v, ar: v, en: v };
}
function pairs(key, arr) {
  const map = T[key] || {};
  return (Array.isArray(arr) ? arr : []).map((v) => pair(map, v));
}
const DUE_SOURCE = { manual: ['MANUAL', 'Manual date'], auto: ['AUTO', 'Auto from delivery + grace'], none: ['NONE', 'Not set'] };
function dueSourcePair(v) { const p = pair(DUE_SOURCE, v); return p; }
function statePair(v) { const p = pair(STATES, v); return p; }
function permsI18n() { const o = {}; for (const k of Object.keys(PERMS)) o[k] = { code: PERMS[k][0], ar: null, en: PERMS[k][1] }; return o; }

// القوايم اللي /api/public بيبعتها — نضيف لكل واحدة <name>_i18n بنفس الترتيب
function i18nFor(lists) {
  const L = lists || {};
  const arr = (k) => (Array.isArray(L[k]) ? L[k].map((x) => String((x && x.label) || x || '').trim()).filter(Boolean) : []);
  const out = {};
  for (const k of ['truck_types', 'cargo_kinds', 'qty_units', 'cargo_types', 'permit_options', 'trip_types', 'pay_methods', 'pay_terms', 'installment_plans', 'countries', 'weight_ranges', 'transport_types', 'payment_methods', 'trailer_types', 'price_units']) {
    if (!Array.isArray(L[k])) continue;
    if (k === 'installment_plans') {
      out[k + '_i18n'] = arr(k).map((n) => ({ code: n, ar: n + ' أقساط', en: n + ' instalments' }));
    } else if (k === 'weight_ranges') {
      out[k + '_i18n'] = (L.weight_ranges || []).map((w) => Object.assign(pair(T.weight_ranges, (w && w.label) || w), { tons: w && w.tons != null ? w.tons : null }));
    } else {
      out[k + '_i18n'] = pairs(k, arr(k));
    }
  }
  return out;
}

module.exports = { pairs, pair, statePair, dueSourcePair, permsI18n, i18nFor, T, STATES, PERMS, DUE_SOURCE };
