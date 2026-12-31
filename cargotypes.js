'use strict';
// ============================================================================
// cargotypes.js — المصدر الوحيد لأنواع البضاعة في النظام (بند ٤٨٤ — ١٨ ديسمبر ٢٠٢٦)
// كان فيه ٣ قوايم متعارضة: cargo.js (٢١ نوع بكود ومقطورات) · meta.js lists.cargo_types (١٣ نص) ·
// i18n.js cargo_types (١٤ اسم بكود وإنجليزي) — والمطابق بينهم كان ٢ بس.
// من هنا ورايح: أي حد عايز القايمة يقراها من الملف ده — مفيش قايمة تانية مكتوبة في أي ملف تاني.
//   CANON      = [code, ar, en, trailers[]] — الأنواع الرسمية بكودها ومقطوراتها
//   LEGACY_ONLY= أنواع كانت في قوايم قديمة (شاشة الطلب/i18n) ومش في cargo.js — اتضمّت بدل ما تختفي،
//                عشان طلبات قديمة وأصناف عملاء ما تبقاش قيمة مش معروفة. محمد يراجعها ويقول اللي يتشال.
// ============================================================================
const CANON = [
  ['GENERAL', 'بضائع عامة', 'General cargo', ['CURTAIN', 'OPEN', 'CONTAINER']],
  ['DRYFOOD', 'مواد غذائية جافة', 'Dry foodstuffs', ['CURTAIN', 'CONTAINER']],
  ['CHILLED', 'مواد غذائية مبردة', 'Chilled food', ['REEFER']],
  ['FROZEN', 'مواد غذائية مجمدة', 'Frozen food', ['REEFER']],
  ['BEVERAGES', 'مشروبات', 'Beverages', ['CURTAIN', 'FLATBED']],
  ['CONSTRUCTION', 'مواد بناء', 'Construction materials', ['FLATBED', 'OPEN', 'CONTAINER']],
  ['CEMENT', 'أسمنت وكلنكر', 'Cement & clinker', ['TIPPER', 'TANKER', 'OPEN']],
  ['BULK', 'بضائع سائبة', 'Bulk cargo', ['TIPPER', 'OPEN']],
  ['STEEL', 'حديد وصلب', 'Steel', ['FLATBED', 'OPEN']],
  ['LIQUIDCHEM', 'كيماويات سائلة', 'Liquid chemicals', ['TANKER']],
  ['OILS', 'زيوت وشحوم', 'Oils & lubricants', ['TANKER']],
  ['FERTILIZER', 'أسمدة', 'Fertilizers', ['CURTAIN', 'OPEN']],
  ['CONTAINERS', 'حاويات', 'Containers', ['CONTAINER']],
  ['HEAVY', 'معدات ثقيلة', 'Heavy equipment', ['LOWBED']],
  ['VEHICLES', 'سيارات', 'Vehicles', ['CARCARRIER']],
  ['FEED', 'أعلاف', 'Animal feed', ['CURTAIN', 'OPEN']],
  ['TEXTILES', 'منسوجات', 'Textiles', ['CURTAIN', 'CONTAINER']],
  ['ELECTRONICS', 'أجهزة كهربائية', 'Electronics', ['CURTAIN', 'CONTAINER']],
  ['TIMBER', 'أخشاب', 'Timber', ['OPEN', 'FLATBED']],
  ['MARBLE', 'رخام وجرانيت', 'Marble & granite', ['FLATBED']],
  ['HAZMAT', 'مواد خطرة', 'Hazardous (ADR)', ['TANKER', 'CURTAIN']],
  // ---- أنواع كانت في القوايم القديمة بس (شاشة الطلب في meta.js / i18n.js) ----
  ['STEEL_METALS', 'حديد ومعادن', 'Steel & metals', ['FLATBED', 'OPEN'], true],
  ['CEMENT_BUILDING', 'أسمنت ومواد بناء', 'Cement & building materials', ['FLATBED', 'OPEN', 'CONTAINER'], true],
  ['BAGS_SAND_GRAVEL', 'أجولة ورمل وزلط', 'Bags, sand & gravel', ['OPEN', 'TIPPER'], true],
  ['PHARMA_MEDICAL', 'أدوية ومستلزمات طبية', 'Pharmaceuticals & medical supplies', ['CURTAIN'], true],
  ['EQUIPMENT_DEVICES', 'أجهزة ومعدات', 'Equipment & machinery', ['FLATBED', 'LOWBED'], true],
  ['FURNITURE_TIMBER', 'موبيليا وأخشاب', 'Furniture & timber', ['CURTAIN', 'FLATBED'], true],
  ['PAPER_CARTON', 'ورق وكرتون', 'Paper & cardboard', ['CURTAIN', 'CONTAINER'], true],
  ['PLASTICS_RAW', 'بلاستيك وخامات', 'Plastics & raw materials', ['CURTAIN', 'OPEN'], true],
  ['POTATOES', 'بطاطس', 'Potatoes', ['OPEN', 'CURTAIN'], true],
  ['FOOD_BEVERAGE', 'أغذية ومشروبات', 'Food & beverages', ['CURTAIN', 'REEFER'], true],
  ['FERTILIZER_CROPS', 'أسمدة ومحاصيل', 'Fertilizers & crops', ['CURTAIN', 'OPEN'], true],
  ['OTHER', 'أخرى', 'Other', ['CURTAIN', 'OPEN'], true],
];

const AR = CANON.map(x => x[1]);
const BY_CODE = new Map(CANON.map(x => [x[0], { code: x[0], ar: x[1], en: x[2], trailers: x[3], legacy: x[4] === true }]));
const BY_AR = new Map(CANON.map(x => [x[1], BY_CODE.get(x[0])]));

// القايمة العربية بالترتيب — دي اللي بتظهر في شاشات الطلب والتطبيقات
function arList() { return AR.slice(); }
// خريطة { عربي: [كود, إنجليزي] } — نفس شكل i18n.js
function i18nMap() { const o = {}; for (const [code, ar, en] of CANON) o[ar] = [code, en]; return o; }
// صفوف cargo.js: [code, ar, en, trailers]
function seedRows() { return CANON.map(([code, ar, en, tr]) => [code, ar, en, tr.slice()]); }
function byAr(name) { return BY_AR.get(String(name == null ? '' : name).trim()) || null; }
function byCode(code) { return BY_CODE.get(String(code == null ? '' : code).trim().toUpperCase()) || null; }
function enOf(name) { const r = byAr(name); return r ? r.en : null; }

// بند CARGO-FREE-TEXT (2026-12-25): نص البضاعة حر، فـ«بضاعة عامة» و«بضائع عامة» كانوا نوعين مختلفين
// بحرف واحد. التطبيع الحرفي لوحده (همزات/تاء مربوطة/مسافات) مش بيمسك الفرق ده، فبنضيف بدائل صريحة
// معروفة — وأي نص مش معروف بيفضل زي ما هو (نص حر مسموح) وما بيتخمّنش.
const VARIANTS = {
  'بضاعة عامة': 'GENERAL',
  'بضائع عامه': 'GENERAL',
  'عامة': 'GENERAL',
  'مواد غذائية': 'DRYFOOD',
  'مواد غدائية جافة': 'DRYFOOD',
  'حديد': 'STEEL',
  'صلب': 'STEEL',
  'أخشاب': 'TIMBER',
  'خشب': 'TIMBER',
  'حاويات': 'CONTAINERS',
  'حاوية': 'CONTAINERS',
};
function normAr(v) {
  return String(v == null ? '' : v).trim().replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u0640]/g, '').replace(/\s+/g, ' ');
}
const BY_NORM = new Map(CANON.map(x => [normAr(x[1]), x[0]]));
const VAR_NORM = new Map(Object.entries(VARIANTS).map(([k, code]) => [normAr(k), code]));
// بيرجع { code, ar, en, canonical:true } للنص المعروف، أو null لنص حر مش معياري
function canonOf(v) {
  const raw = String(v == null ? '' : v).trim();
  if (!raw) return null;
  const direct = byAr(raw) || byCode(raw);
  if (direct) return direct;
  const n = normAr(raw);
  const code = BY_NORM.get(n) || VAR_NORM.get(n);
  return code ? BY_CODE.get(code) || null : null;
}

// بند CARGO-FREE-TEXT (قرار محمد ٢٥ ديسمبر): التخزين كود، والقراية بتحوّل النص القديم.
// resolve() بيشتغل على أي قيمة مخزّنة (كود أو نص حر قديم) وبيرجع الكود الرسمي — من غير أي تعديل داتا.
function resolve(v) {
  const raw = String(v == null ? '' : v).trim();
  if (!raw) return { code: null, ar: null, raw: '', canonical: false };
  const hit = canonOf(raw);
  return hit ? { code: hit.code, ar: hit.ar, raw, canonical: true } : { code: null, ar: null, raw, canonical: false };
}

// ============================================================================
// CARGO-TYPE-NO-EN (2026-12-31): قائمة الشيت اللي بتتزرع في جدول cargo_types بأكواد SH* كانت عربي بس،
//   فـname_en كان فاضي في كل الـ٢٥ صف ⇒ الشاشة الإنجليزية كانت بتعرض «Cargo: قمح».
//   CANON مش نفس القايمة (٢ من ٢٥ بس بيتطابقوا)، فالإنجليزي هنا مكتوب بالأسماء نفسها.
//   SH14 «مهيات» سايبها فاضية عن قصد: المصطلح مش واضح (مياه؟ مهيّئات؟) ومحتاج كلمة محمد.
// ============================================================================
const SHEET_EN = {
  'حاوية مغلقه': 'Closed container',
  'بطاطس': 'Potatoes',
  'دريس': 'Hay',
  'تبن': 'Straw',
  'قش': 'Chaff',
  'قمح': 'Wheat',
  'ذرة': 'Corn',
  'بنجر': 'Sugar beet',
  'اعلاف': 'Animal feed',
  'كيماوي': 'Chemicals',
  'اسمنت شكاير': 'Bagged cement',
  'اسمنت سايب': 'Bulk cement',
  'مواد غذائية معبئة': 'Packaged foodstuffs',
  'مهيات': '',
  'معدات خفيفة': 'Light equipment',
  'سيراميك': 'Ceramic',
  'مواد محجرية سائبة': 'Bulk quarry materials',
  'رخام': 'Marble',
  'مواد بترولية': 'Petroleum products',
  'فاكهه وخضروات': 'Fruits and vegetables',
  'لحم مجمده': 'Frozen meat',
  'منظفات وزيوت': 'Detergents and oils',
  'طوب': 'Bricks',
  'اخري': 'Other'
};
const normName = (s) => String(s == null ? '' : s).replace(/[\u064B-\u065F\u0670]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
const SHEET_EN_NORM = new Map(Object.entries(SHEET_EN).map(([k, v]) => [normName(k), v]));
// إنجليزي لاسم بضاعة عربي: CANON الأول (أدق) وبعده قايمة الشيت
function enForName(name) {
  const canon = enOf(name); if (canon) return canon;
  const v = SHEET_EN_NORM.get(normName(name));
  return v ? v : null;
}
// تعبئة name_en للصفوف اللي فاضية بس — آمنة ومتكرّرة، ومابتلمسش صف متعبّي
function backfillEn(db) {
  let n = 0;
  try {
    const rows = db.prepare("SELECT code,name_ar FROM cargo_types WHERE COALESCE(TRIM(name_en),'')=''").all();
    const up = db.prepare('UPDATE cargo_types SET name_en=? WHERE code=?');
    for (const r of rows) { const en = enForName(r.name_ar); if (en) { try { up.run(en, r.code); n++; } catch (e) {} } }
  } catch (e) {}
  return n;
}
module.exports = { CANON, SHEET_EN, arList, i18nMap, seedRows, byAr, byCode, enOf, enForName, backfillEn, canonOf, normAr, resolve, AR };
