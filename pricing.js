'use strict';
// حاسبة التسعير الاسترشادي بالشرائح (زي شرائح الكهرباء): كل جزء من المسافة بيتحاسب بسعر شريحته.
//   سعر الطن          = مجموع (كيلومترات كل شريحة × سعر الشريحة للطن/كم)
//   السعر الأساسي     = سعر الطن × الوزن الأساسي (الوزن الأقل منه يتحاسب كالأساسي)
//   معامل الوزن       = 1 + مجموع (الأطنان فوق الأساسي في كل شريحة وزن × نسبة الشريحة)
//   معامل السولار     = السعر الحالي ÷ السعر المرجعي (قرار محمد ١٦ ديسمبر ٢٠٢٦: يتطبق على السعر كله، لا على نسبة منه)
//   وقود مقاس (2026-12-17) = كم × (لتر/١٠٠كم لنوع العربية) × (سعر السولار − المرجع) — تكلفة محسوبة من التشغيل بدل معامل على السعر كله
//   السعر الاسترشادي  = السعر الأساسي × معامل الوزن × معامل السولار × باقي المعاملات + الإضافات الثابتة
// كل الأرقام تتعدّل من صفحة (التسعير) داخل النظام، والحاسبة العامة على الموقع تستخدم نفس الدالة.
const D = require('./db');
const GC = require('./geocatalog');   // 2026-12-14: كتالوج الأماكن + مسافات الطريق الحقيقية

const PLACES = [['القاهرة', 30.04, 31.24], ['الجيزة', 30.01, 31.21], ['الإسكندرية', 31.2, 29.92], ['بورسعيد', 31.26, 32.3], ['السويس', 29.97, 32.55], ['الإسماعيلية', 30.6, 32.27], ['دمياط', 31.42, 31.81], ['المنصورة', 31.04, 31.38],
  ['طنطا', 30.79, 31.0], ['الزقازيق', 30.59, 31.5], ['بنها', 30.46, 31.18], ['شبين الكوم', 30.55, 31.01], ['دمنهور', 31.04, 30.47], ['كفر الشيخ', 31.11, 30.94], ['الفيوم', 29.31, 30.84], ['بني سويف', 29.07, 31.1], ['المنيا', 28.1, 30.75],
  ['أسيوط', 27.18, 31.18], ['سوهاج', 26.56, 31.69], ['قنا', 26.16, 32.72], ['الأقصر', 25.69, 32.64], ['أسوان', 24.09, 32.9], ['الغردقة', 27.26, 33.81], ['سفاجا', 26.73, 33.94], ['مرسى مطروح', 31.35, 27.24], ['الخارجة', 25.44, 30.55],
  ['العريش', 31.13, 33.8], ['العين السخنة', 29.6, 32.32], ['العاشر من رمضان', 30.3, 31.74], ['السادس من أكتوبر', 29.94, 30.92], ['مدينة السادات', 30.36, 30.53], ['برج العرب', 30.85, 29.6], ['العاصمة الإدارية', 30.02, 31.76],
  ['العبور', 30.23, 31.48], ['بدر', 30.14, 31.72], ['العلمين', 30.83, 28.95], ['كوم أمبو', 24.47, 32.95], ['إدفو', 24.98, 32.87], ['نجع حمادي', 26.05, 32.24], ['توشكى', 22.7885, 31.4387], ['شرق العوينات', 22.5732, 28.5232], ['أبو سمبل', 22.34, 31.63],
  // مدن ومناطق صناعية إضافية
  ['حلوان', 29.85, 31.33], ['15 مايو', 29.85, 31.38], ['القاهرة الجديدة', 30.03, 31.47], ['الشروق', 30.13, 31.62], ['الشيخ زايد', 30.04, 30.98], ['شبرا الخيمة', 30.13, 31.24], ['قليوب', 30.18, 31.21], ['الخانكة', 30.22, 31.37],
  ['العياط', 29.62, 31.26], ['المحلة الكبرى', 30.97, 31.17], ['كفر الزيات', 30.82, 30.82], ['زفتى', 30.71, 31.24], ['منوف', 30.47, 30.93], ['قويسنا', 30.56, 31.15], ['ميت غمر', 30.72, 31.26], ['السنبلاوين', 30.88, 31.46],
  ['المنزلة', 31.16, 31.94], ['جمصة', 31.44, 31.52], ['رأس البر', 31.51, 31.82], ['دمياط الجديدة', 31.44, 31.68], ['دسوق', 31.13, 30.65], ['بلطيم', 31.55, 31.09], ['كفر الدوار', 31.13, 30.13], ['رشيد', 31.4, 30.42], ['إدكو', 31.3, 30.3],
  ['العامرية', 31.03, 29.8], ['النوبارية', 30.67, 30.07], ['وادي النطرون', 30.4, 30.35], ['الحمام', 30.83, 29.39], ['الضبعة', 31.03, 28.43], ['السلوم', 31.55, 25.15], ['سيوة', 29.2, 25.52],
  ['بلبيس', 30.42, 31.56], ['منيا القمح', 30.51, 31.35], ['فاقوس', 30.73, 31.8], ['الصالحية الجديدة', 30.6, 31.95], ['القنطرة', 30.85, 32.32], ['فايد', 30.32, 32.3], ['الأدبية', 29.87, 32.47], ['بورفؤاد', 31.25, 32.32], ['شرق بورسعيد', 31.22, 32.45],
  ['رأس سدر', 29.59, 32.7], ['أبو زنيمة', 29.04, 33.1], ['الطور', 28.24, 33.62], ['شرم الشيخ', 27.92, 34.33], ['دهب', 28.5, 34.51], ['نويبع', 29.03, 34.66], ['طابا', 29.49, 34.9], ['الزعفرانة', 29.11, 32.65], ['رأس غارب', 28.36, 33.08],
  ['القصير', 26.1, 34.28], ['مرسى علم', 25.07, 34.89], ['الواسطى', 29.34, 31.2], ['مغاغة', 28.65, 30.84], ['بني مزار', 28.5, 30.8], ['سمالوط', 28.31, 30.71], ['ملوي', 27.73, 30.84], ['ديروط', 27.56, 30.81], ['منفلوط', 27.31, 30.97],
  ['طهطا', 26.77, 31.5], ['جرجا', 26.34, 31.89], ['قوص', 25.91, 32.76], ['إسنا', 25.29, 32.55], ['الداخلة', 25.5, 28.98], ['الفرافرة', 27.06, 27.97], ['الواحات البحرية', 28.35, 28.87],
  // القاهرة
  ['مدينة نصر', 30.06, 31.33], ['المعادي', 29.96, 31.26], ['التبين', 29.79, 31.3], ['المرج', 30.15, 31.34], ['عين شمس', 30.13, 31.32], ['السلام', 30.17, 31.42], ['المقطم', 30.02, 31.3], ['مصر الجديدة', 30.09, 31.32],
  // الجيزة
  ['الحوامدية', 29.9, 31.25], ['البدرشين', 29.85, 31.27], ['الصف', 29.57, 31.28], ['أطفيح', 29.42, 31.25], ['أوسيم', 30.12, 31.13], ['كرداسة', 30.03, 31.11], ['منشأة القناطر', 30.18, 31.05], ['أبو النمرس', 29.95, 31.22], ['أبو رواش', 30.05, 31.1], ['حدائق أكتوبر', 29.9, 30.85],
  // القليوبية
  ['القناطر الخيرية', 30.19, 31.13], ['طوخ', 30.35, 31.2], ['شبين القناطر', 30.31, 31.32], ['كفر شكر', 30.55, 31.25], ['قها', 30.28, 31.2], ['الخصوص', 30.16, 31.31],
  // الإسكندرية
  ['الدخيلة', 31.13, 29.82], ['أبو قير', 31.32, 30.06], ['سيدي كرير', 31.0, 29.65], ['الكيلو 21', 31.05, 29.73],
  // البحيرة
  ['أبو المطامير', 30.91, 30.17], ['أبو حمص', 31.09, 30.31], ['الدلنجات', 30.83, 30.53], ['المحمودية', 31.18, 30.53], ['الرحمانية', 31.1, 30.64], ['إيتاي البارود', 30.89, 30.66], ['حوش عيسى', 30.91, 30.29], ['شبراخيت', 31.03, 30.71], ['كوم حمادة', 30.76, 30.7], ['مدينة بدر البحيرة', 30.73, 30.67],
  // كفر الشيخ
  ['فوه', 31.2, 30.55], ['مطوبس', 31.3, 30.52], ['الحامول', 31.31, 31.15], ['بيلا', 31.17, 31.22], ['الرياض', 31.24, 30.94], ['سيدي سالم', 31.27, 30.79], ['قلين', 31.05, 30.92], ['مصيف بلطيم', 31.59, 31.1],
  // الغربية
  ['السنطة', 30.75, 31.13], ['قطور', 30.97, 30.95], ['بسيون', 30.94, 30.82], ['سمنود', 30.96, 31.24],
  // المنوفية
  ['أشمون', 30.3, 30.98], ['الباجور', 30.43, 31.04], ['تلا', 30.68, 30.94], ['الشهداء', 30.6, 30.9], ['بركة السبع', 30.63, 31.08], ['سرس الليان', 30.44, 30.96],
  // الدقهلية
  ['طلخا', 31.05, 31.37], ['دكرنس', 31.09, 31.6], ['أجا', 30.94, 31.29], ['بلقاس', 31.21, 31.36], ['شربين', 31.19, 31.52], ['منية النصر', 31.13, 31.65], ['تمي الأمديد', 30.93, 31.53], ['الجمالية', 31.18, 31.86], ['نبروه', 31.09, 31.3], ['المطرية دقهلية', 31.18, 32.03], ['بني عبيد', 31.03, 31.64],
  // دمياط
  ['فارسكور', 31.33, 31.71], ['كفر سعد', 31.36, 31.68], ['الزرقا', 31.2, 31.62], ['عزبة البرج', 31.5, 31.84], ['ميناء دمياط', 31.47, 31.76],
  // الشرقية
  ['أبو حماد', 30.53, 31.67], ['أبو كبير', 30.73, 31.67], ['ههيا', 30.67, 31.59], ['ديرب نجم', 30.75, 31.44], ['كفر صقر', 30.79, 31.63], ['الحسينية', 30.86, 31.92], ['أولاد صقر', 30.94, 31.7], ['الإبراهيمية', 30.72, 31.57], ['مشتول السوق', 30.36, 31.38], ['القرين', 30.62, 31.73], ['صان الحجر', 30.98, 31.88],
  // الإسماعيلية
  ['التل الكبير', 30.54, 31.79], ['أبو صوير', 30.56, 32.0], ['القصاصين', 30.56, 31.93],
  // شمال سيناء
  ['الشيخ زويد', 31.21, 34.11], ['رفح', 31.28, 34.24], ['بئر العبد', 31.02, 33.0], ['الحسنة', 30.47, 33.79], ['نخل', 29.91, 33.75],
  // جنوب سيناء
  ['أبو رديس', 28.89, 33.19], ['سانت كاترين', 28.56, 33.95],
  // الفيوم
  ['سنورس', 29.41, 30.87], ['إطسا', 29.24, 30.79], ['طامية', 29.48, 30.96], ['أبشواي', 29.36, 30.68], ['يوسف الصديق', 29.33, 30.62], ['كوم أوشيم', 29.53, 30.88],
  // بني سويف
  ['ببا', 28.93, 30.98], ['الفشن', 28.82, 30.9], ['ناصر', 29.15, 31.13], ['إهناسيا', 29.09, 30.93], ['سمسطا', 28.92, 30.85], ['بني سويف الجديدة', 29.07, 31.15], ['كوم أبو راضي', 29.21, 31.05],
  // المنيا
  ['العدوة', 28.68, 30.69], ['مطاي', 28.42, 30.78], ['أبو قرقاص', 27.93, 30.84], ['دير مواس', 27.64, 30.85], ['المنيا الجديدة', 28.08, 30.82],
  // أسيوط
  ['القوصية', 27.44, 30.82], ['أبنوب', 27.27, 31.15], ['أبو تيج', 27.04, 31.32], ['الغنايم', 26.89, 31.33], ['ساحل سليم', 27.05, 31.42], ['البداري', 26.99, 31.42], ['صدفا', 26.97, 31.37], ['الفتح', 27.2, 31.25], ['أسيوط الجديدة', 27.24, 31.08],
  // سوهاج
  ['أخميم', 26.56, 31.75], ['المراغة', 26.7, 31.6], ['طما', 26.9, 31.43], ['البلينا', 26.24, 32.0], ['المنشأة', 26.47, 31.8], ['دار السلام', 26.26, 31.95], ['ساقلتة', 26.62, 31.7], ['جهينة', 26.67, 31.5], ['سوهاج الجديدة', 26.48, 31.78],
  // قنا
  ['دشنا', 26.13, 32.47], ['أبو تشت', 26.13, 32.1], ['فرشوط', 26.06, 32.16], ['قفط', 26.0, 32.81], ['نقادة', 25.9, 32.72], ['الوقف', 26.07, 32.38], ['قنا الجديدة', 26.2, 32.75],
  // الأقصر
  ['أرمنت', 25.62, 32.53], ['الطود', 25.58, 32.53], ['البياضية', 25.73, 32.7],
  // أسوان
  ['دراو', 24.4, 32.92], ['نصر النوبة', 24.55, 32.98], ['كلابشة', 23.95, 32.86],
  // البحر الأحمر
  ['الشلاتين', 23.13, 35.59], ['برنيس', 23.95, 35.47], ['حلايب', 22.22, 36.64], ['الجونة', 27.4, 33.68], ['سهل حشيش', 27.05, 33.89],
  // الوادي الجديد
  ['باريس', 24.68, 30.6], ['بلاط', 25.56, 29.27],
  // مطروح
  ['سيدي براني', 31.61, 25.92], ['النجيلة', 31.45, 26.47], ['العلمين الجديدة', 30.88, 28.93], ['سيدي عبد الرحمن', 30.96, 28.74],
  // مراكز ومدن جديدة ناقصة
  ['الكردي', 31.12, 31.73], ['ميت سلسيل', 31.17, 31.81], ['محلة دمنة', 31.07, 31.47], ['المنصورة الجديدة', 31.47, 31.33], ['كفر البطيخ', 31.39, 31.73], ['ميت أبو غالب', 31.27, 31.63], ['السرو', 31.23, 31.64], ['الروضة', 31.33, 31.66], ['القنايات', 30.62, 31.45], ['منشأة أبو عمر', 30.9, 32.0], ['الإسماعيلية الجديدة', 30.6, 32.23], ['القرنة', 25.73, 32.6], ['الزينية', 25.83, 32.68], ['الفيوم الجديدة', 29.27, 30.9], ['أسوان الجديدة', 24.15, 32.88]];
// أسماء أخرى بيكتبها الناس للمكان نفسه (المحافظة، الاختصار، الرقم بدل الكلمة)
const ALIASES = { 'السادس من أكتوبر': ['6 أكتوبر', 'أكتوبر', 'مدينة 6 أكتوبر', 'السادس'], 'العاشر من رمضان': ['10 رمضان', 'العاشر'], 'الإسكندرية': ['اسكندرية', 'إسكندرية'], 'مرسى مطروح': ['مطروح'],
  'العين السخنة': ['السخنة', 'عين السخنة'], 'العاصمة الإدارية': ['العاصمة', 'العاصمة الإدارية الجديدة'], 'الزقازيق': ['الشرقية'], 'المنصورة': ['الدقهلية'], 'طنطا': ['الغربية'], 'شبين الكوم': ['المنوفية'], 'دمنهور': ['البحيرة'],
  'بنها': ['القليوبية'], 'الخارجة': ['الوادي الجديد'], 'الغردقة': ['البحر الأحمر'], 'العريش': ['شمال سيناء'], 'الطور': ['جنوب سيناء', 'طور سيناء'], 'كفر الشيخ': ['كفرالشيخ'], 'مدينة السادات': ['السادات'],
  'القاهرة الجديدة': ['التجمع', 'التجمع الخامس'], 'المحلة الكبرى': ['المحلة'], 'شبرا الخيمة': ['شبرا'], 'الصالحية الجديدة': ['الصالحية'], 'العبور': ['مدينة العبور'], 'بدر': ['مدينة بدر'], 'الجيزة': ['جيزة'], 'القنطرة': ['القنطرة غرب', 'القنطرة شرق'], 'الواحات البحرية': ['الباويطي'], 'بلطيم': ['البرلس'], 'النوبارية': ['النوبارية الجديدة'], 'الدخيلة': ['ميناء الدخيلة'], 'أبو قير': ['ميناء أبو قير'], 'المطرية دقهلية': ['المطرية الدقهلية'], 'مدينة بدر البحيرة': ['بدر البحيرة'], 'سانت كاترين': ['سانت كاترين'], 'الكيلو 21': ['الكيلو ٢١'], 'القناطر الخيرية': ['القناطر'], 'ميناء دمياط': ['ميناء دمياط'], 'أبو رواش': ['ابو رواش الصناعية'], 'القاهرة': ['مصر', 'قاهرة'] };
const ROUND_STEPS = [0, 1, 5, 10, 25, 50, 100, 250, 500];   // بند 543 (قرار محمد ١٨ ديسمبر ٢٠٢٦): ٢٥٠ و٥٠٠ دخلوا القايمة — التقريب الافتراضي بقى لأقرب ٥٠٠
const { FUEL_REF, FUEL_REF_DATE, FUEL_REF_NOTE, FUEL_PRICE_DATE } = require('./fuel-ref');   // رقم واحد في مكان واحد: fuel-ref.js
// أرضية الوزن (جدول 380): ترجع أقل سعر مسموح لهذا الوزن. صفر = لا أرضية.
// UI-075 (أمر main ١ يناير ٢٠٢٧): النطاق الافتراضي ١٥٪ — صفر كان بيخلي «من – إلى» مايظهرش في الحاسبة.
//   القيمة من settings.reftariff_spread لو مسجّلة (٠–١)، وإلا ٠٫١٥. قابلة للتغيير من الإعدادات من غير كود.
// DEC-MIN-TRIP-PRICE-8000 (قرار محمد ١٧ ديسمبر): الحد الأدنى لسعر النقلة ٨٬٠٠٠ ج.م على سعر العميل.
//   القيمة من settings.min_trip_price لو مسجّلة، وإلا ٨٬٠٠٠. قابلة للتغيير من الإعدادات من غير كود.
function _defaultMinPrice() {
  try { const v = Number(((require('./db').getSettings() || {}).min_trip_price)); if (Number.isFinite(v) && v >= 0 && v <= 1e7) return v; } catch (e) { }
  return 8000;
}

function _defaultSpread() {
  try { const v = Number(((require('./db').getSettings() || {}).reftariff_spread)); if (Number.isFinite(v) && v >= 0 && v <= 1) return v; } catch (e) { }
  return 0.15;
}

function floorFor(cfg, tons) {
  const wf = (cfg && cfg.weight_floor) || null; if (!wf || !wf.on) return 0;
  const t = +tons || 0, t1 = +wf.t1_tons || 30, t2 = +wf.t2_tons || 50;
  if (t <= t1) return +wf.t1_egp || 0;
  if (t <= t2) return +wf.t2_egp || 0;
  const step = Math.max(1, +wf.step_tons || 5), egp = +wf.step_egp || 0;
  return (+wf.t2_egp || 0) + Math.ceil((t - t2) / step) * egp;
}

function defaults() {
  const types = ((D.getSettings().lists.pricing_truck_types && D.getSettings().lists.pricing_truck_types.length) ? D.getSettings().lists.pricing_truck_types : (D.getSettings().lists.truck_types || [])).slice(0, 30);
  return {
    enabled: true, public_on: true, show_tariff: true, base_tons: 40, min_km: 50,
    // بند 543 (قرار محمد ١٨ ديسمبر ٢٠٢٦): معادلة التسعير v2 — ٥ شرائح كيلومتر، وسعر الطن/كم في كل شريحة إعداد من شاشة التسعير مش رقم مدفون.
    tiers: [{ upto: 70, rate: 4 }, { upto: 120, rate: 3.5 }, { upto: 200, rate: 2 }, { upto: 300, rate: 1.5 }, { upto: null, rate: 1 }],   // ٠–٧٠ × ٤ · ٧٠–١٢٠ × ٣٫٥ · ١٢٠–٢٠٠ × ٢ · ٢٠٠–٣٠٠ × ١٫٥ · فوق ٣٠٠ × ١
    weight_tiers: [{ upto: null, pct: 0.0075 }],
    weight_floor: { on: true, t1_tons: 30, t1_egp: 5000, t2_tons: 50, t2_egp: 6250, step_tons: 5, step_egp: 250 },   // جدول 380: ٣٠ طن = ٥٬٠٠٠ · ٥٠ طن = ٦٬٢٥٠ · +٢٥٠ لكل ٥ طن فوق الـ٥٠
    fuel: { on: true, price: 22.5, base: 0, current: 0, mode: 'whole', l_per_100: {} },   // mode: 'whole' = معامل على السعر كله · 'measured' = لترات مقاسة × سعر السولار
    factors: [
      // بند 543: معامل نوع العربية لكل نوع — القلاب لسه قرار محمد مفتوح، فمعامله ١ ومعلّم pending عشان يبان في الشاشة إنه محتاج قرار
      { id: 'truck', name: 'نوع السيارة', ask: true, options: require('./clienttrucktypes').clientTruckTypes(types.length ? types : ['تريلا']).map(t => ({ label: t, mult: 1, add: 0, pending: /قلاب/.test(String(t)) || undefined })) },
      { id: 'road', name: 'حالة الطريق', ask: false, options: [{ label: 'طريق عادي', mult: 1, add: 0 }] },
      { id: 'market', name: 'حالة السوق', ask: false, options: [{ label: 'عادي', mult: 1, add: 0 }] },
      { id: 'kind', name: 'نوع النقل', ask: false, options: [{ label: 'نقل عادي', mult: 1, add: 0 }] },
      { id: 'insurance', name: 'التأمين', ask: false, options: [{ label: 'بدون تأمين', mult: 1, add: 0 }] }],
    min_price: _defaultMinPrice(), km_factor: 1, round_to: 500, spread: _defaultSpread(), road_factor: 1.25, rough: { on: true, pct: 15 }, routes: [], places: [],   // بند 543: تقريب لأقرب ٥٠٠ · rough = زيادة الطريق الوعر على كيلومتراته بس (road_factor فضل لمسافة الطريق العامة)
    // ---- 2026-12-07: مدخلات المحور والحد المسموح والتكلفة والهامش (كلها إعدادات، لا أرقام في الكود) ----
    policy: { increase_pct: 0, max_weight_tons: 0, over_limit_pct: 0, over_limit_egp: 0, block_over: false },
    // ROAD-COST (٢ يناير ٢٠٢٧ — أمر main): «مصروف الطريق شامل السعر ولا على العميل؟» كان سؤال
    //   في الشاشة ومفيش له حقل. الحقل هنا، **مقفول وبصفر افتراضيًا** ⇒ صفر أثر على أي رقم لحد
    //   ما الإدارة تحط مبلغ. mode='included' = المبلغ جوّه السعر (سطر عرض بس) ·
    //   mode='on_client' = المبلغ بيتضاف على اللي العميل بيدفعه.
    // ROAD-COST-ON-CLIENT (٢ يناير ٢٠٢٧ — قرار محمد): الافتراضي **«على العميل»**، ومفيش مبلغ في
    //   الواجهة خالص (شيلنا خانة الرقم). الحقل في المحرك فاضل مقفول بصفر، والتحصيل متوقف على
    //   amount > 0 (pricing.js:800) ⇒ صفر أثر على أي رقم لحد ما الإدارة تحط مبلغ من الـAPI.
    road_cost: { on: true, mode: 'on_client', amount: 0, currency: 'EGP' },
    // TRUCK-LEN (٢ يناير ٢٠٢٧ — أمر main): عمود trucks.len_m فاضي (NULL) على الـ١٢ عربية كلها،
    //   فقايمة الأطوال بقت إعداد لكل نوع مركبة من الشاشة، مش قراءة من عربية حقيقية.
    //   المفتاح = اسم نوع المركبة، القيمة = الطول بالمتر. فاضي = مفيش طول متسجل.
    truck_len: {},
    truck_cap: {},   // 2026-12-10 (محمد): الحمل المسموح لكل نوع عربية (طن) — إعداد مستقل عن «الحد الأدنى للفوترة». فاضي = نرجع لـ truck_type_min_tons
    axles: { on: true, options: [
      { n: 2, label: '٢ محور', max_tons: 0, mult: 1, add: 0 },
      { n: 3, label: '٣ محاور', max_tons: 0, mult: 1, add: 0 },
      { n: 4, label: '٤ محاور', max_tons: 0, mult: 1, add: 0 },
      { n: 5, label: '٥ محاور', max_tons: 0, mult: 1, add: 0 }] },
    //     2026-12-17: موديل التكلفة الأرضية — كل معامل هنا يُعدَّل من شاشة التسعير، لا رقم في الكود
    cost: { on: false, driver_in: true, per_km: [{ upto: null, rate: 0 }], per_trip: 0, per_ton: 0, truck_mult: {},
      fuel: { l_per_100: {}, l_per_100_empty: 0, empty_factor: 0 }, driver: { per_day: 0, km_per_day: 350 }, maint: { per_1000km: 0 }, deprec: { per_km: 0 },
      toll: { per_km: 0, per_trip: 0 }, take_pct: 0, mult: 1, driver_pct: 0, src: '' },
    // 2026-12-17 (موديل محمد عبر main): الأسعار المقترحة للطن — صفوف قابلة للتعديل من الشاشة
    proposal: { tons: 40, jumbo_per_ton: 0, note: '', rows: [] },
    margin: { min_pct: 0, target_pct: 0 },
    fx: {},
    calib: null,   //     calib: null,   // 2026-12-07: نتيجة آخر معايرة (تُحفظ في الإعدادات وتظهر في تاب المعايرة)
    sample: null,   // 2026-12-10: عيّنة الكشوف — أرقامها null لحد ما تتحقق (التحذير بيترسم منها)
    // ---- 2026-12-07 (قواعد محمد): العطلة/الغرامة (demurrage) — كل رقم في الجدول ده بيتعدّل من الشاشة ----
    demurrage: { on: true, rules: [
      { id: 'local', label: 'محلي / فرش', match: 'محلي', truck: '', free_load_h: 6, free_unload_h: 0, free_days: 0, amount: _DET().amount, currency: 'EGP', unit: 'block6', note: '٦ ساعات مجانية فقط، وبعدها ٥٠٠ ج لكل بلوك ٦ ساعات (قرار محمد ٢١ ديسمبر)' },
      { id: 'local_reefer', label: 'محلي / براد', match: 'محلي', truck: 'براد', free_load_h: 6, free_unload_h: 0, free_days: 0, amount: _DET().reefer, currency: 'EGP', unit: 'block6', note: 'زي الفرش فقط ٧٥٠ ج لكل بلوك ٦ ساعات — ٦ ساعات مجانية فقط (قرار محمد ٢١ ديسمبر)' },
      { id: 'gulf', label: 'الخليج (دولي)', match: 'السعودية، الإمارات، الكويت، قطر، البحرين، عمان', truck: '', free_load_h: 0, free_unload_h: 0, free_days: 0, amount: 100, currency: 'USD', unit: 'block6', unsure: 'unit', note: 'بعد المدة المتفق عليها' },
      { id: 'sudan', label: 'السودان', match: 'السودان', truck: '', free_load_h: 0, free_unload_h: 0, free_days: 15, amount: 1500, currency: 'EGP', unit: 'block6', unsure: 'currency', note: 'بعد ١٥ يوم من التحميل' },
      { id: 'libya', label: 'ليبيا', match: 'ليبيا', truck: '', free_load_h: 0, free_unload_h: 0, free_days: 8, amount: 1500, currency: 'EGP', unit: 'block6', unsure: 'currency', note: 'بعد ٨ أيام من التحميل' },
      { id: 'rafah', label: 'رفح', match: 'رفح', truck: '', free_load_h: 0, free_unload_h: 0, free_days: 3, amount: 2000, currency: 'EGP', unit: 'block6', unsure: 'currency', note: 'بعد ٣ أيام من التحميل', origin: 'العريش', origin_free_days: 2 }],
      note: 'العدّ من وقت التحميل الفعلي لحد وقت التفريغ الفعلي. اللي عليه «لسه مش متأكد» مستني رد محمد (بالساعة ولا باليوم، وعملة الـ١٥٠٠).' },
    note: 'السعر استرشادي وغير ملزم. السعر النهائي بعد مراجعة فريق ديزل لتفاصيل الشحنة.',
  };
}
// ٣١ ديسمبر ٢٠٢٦: أرقام العطلة المحلية مصدرها meta.DEFAULT_SETTINGS (مكان واحد) — مفيش ٥٠٠/٧٥٠ مكتوبين هنا.
const _DET = () => {
  try {
    const d = require('./meta').DEFAULT_SETTINGS || {};
    return { amount: +(d.det_rate_amount != null ? d.det_rate_amount : 500), reefer: +(d.det_rate_amount_reefer != null ? d.det_rate_amount_reefer : 750) };
  } catch (e) { return { amount: 500, reefer: 750 }; }
};

const get = () => {
  const s = D.getSettings().pricing; if (!(s && typeof s === 'object' && Array.isArray(s.tiers))) return defaults();
  const d = defaults(); const out = Object.assign({}, d, s);
  // 2026-12-10: المرجع وتاريخه من fuel-ref.js — مكان واحد، وبيتبعت للواجهة بدل ما تتكتب في app.js
  out.fuel = Object.assign({}, out.fuel || {}, { ref: FUEL_REF, ref_date: FUEL_REF_DATE, price_date: FUEL_PRICE_DATE, ref_note: FUEL_REF_NOTE });
  // 2026-12-07: إعدادات قديمة (قبل المحاور/التكلفة/الهامش/العملات) تُكمَّل من الافتراضي، حتى لا تقع الشاشة والحاسبة
  for (const k of ['policy', 'axles', 'cost', 'margin', 'fx']) { if (!s[k] || typeof s[k] !== 'object') out[k] = d[k]; }
  if (!out.axles.options || !out.axles.options.length) out.axles = d.axles;
  if (!out.cost.per_km || !out.cost.per_km.length) out.cost = d.cost;
  if (typeof out.margin.min_pct !== 'number' || typeof out.margin.target_pct !== 'number') out.margin = d.margin;
  if (typeof out.policy.max_weight_tons !== 'number') out.policy = d.policy;
  if (!out.truck_cap || typeof out.truck_cap !== 'object' || Array.isArray(out.truck_cap)) out.truck_cap = {};
  //   2026-12-10: الحمل المسموح الفعلي بعد الـfallback — الشاشة تعرض الرقم الحقيقي لا خانة فارغة
  { const _tf = (out.factors || []).find(f => f.id === 'truck'); const eff = {};
    for (const o of ((_tf || {}).options || [])) { const n = capacityOf(out, o.label); if (n > 0) eff[String(o.label)] = n; }
    out.truck_cap_eff = eff; }
  return out;
};

// UJ-PRICE-20: توحيد شكل شرائح الوزن قبل التحقق — مصفوفة كائنات، أو مصفوفة أزواج [حتى, نسبة]،
// أو خريطة مفاتيح {"40":{pct}}، أو نص JSON. أي شكل تاني = خطأ صريح بدل حفظ صامت لشرائح فاضية.
function tierList(v, max) {
  const err = (m) => Object.assign(new Error(m), { status: 400 });
  if (v === null || v === undefined || v === '') return [];
  let src = v;
  if (typeof src === 'string') { const s = src.trim(); if (!s) return []; try { src = JSON.parse(s); } catch (e) { throw err('شرائح الوزن: النص مش JSON صالح'); } }
  let arr;
  if (Array.isArray(src)) arr = src.slice();
  else if (typeof src === 'object') arr = Object.keys(src).map((k) => { const e = src[k]; if (Array.isArray(e)) return { upto: e[0], pct: e[1] };
    if (e && typeof e === 'object') return ('upto' in e) ? Object.assign({}, e) : Object.assign({}, e, { upto: k }); return { upto: k, pct: e }; });
  else throw err('شرائح الوزن: شكل غير مفهوم');
  arr = arr.filter((x) => x !== null && x !== undefined && x !== '');
  if (arr.length > max) throw err('شرائح الوزن: ' + max + ' شرائح بحد أقصى');
  return arr;
}

// ---------- تنقية وحفظ الإعدادات ----------
function clean(b, bad) {
  const num = (v, l, min, max) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? +v : NaN); if (!Number.isFinite(n) || n < min || n > max) throw bad(`${l}: اكتب رقم بين ${min} و ${max}`); return n; };
  const txt = (v, l, max) => { const s = String(v ?? '').trim(); if (!s) throw bad(`${l}: مطلوب`); if (s.length > max) throw bad(`${l}: أطول من ${max} حرف`); return s; };
  if (!b || typeof b !== 'object') throw bad('بيانات التسعير غير صحيحة');
  const out = { enabled: !!b.enabled, public_on: !!b.public_on, show_tariff: !!b.show_tariff };
  out.multi_truck_mode = (b.multi_truck_mode === 'full' || b.multi_truck_mode === 'max') ? b.multi_truck_mode : 'tons';
  out.base_tons = num(b.base_tons, 'الوزن الأساسي', 1, 200); out.min_km = num(b.min_km, 'أقل مسافة محاسبة', 0, 500);
  if (!Array.isArray(b.tiers) || !b.tiers.length || b.tiers.length > 20) throw bad('شرائح المسافة: من شريحة واحدة إلى 20 شريحة');
  let prev = 0; out.tiers = b.tiers.map((t, i) => { const last = i === b.tiers.length - 1; const open = last && (t.upto === null || t.upto === '' || t.upto === undefined);
    const upto = open ? null : num(t.upto, `شريحة المسافة ${i + 1} (حتى كم)`, 1, 10000); if (upto !== null && upto <= prev) throw bad(`شريحة المسافة ${i + 1}: نهايتها يجب أن تكون أكبر من نهاية الشريحة السابقة (${prev} كم)`); if (upto !== null) prev = upto;
    return { upto, rate: num(t.rate, `شريحة المسافة ${i + 1} (السعر)`, 0, 1000) }; });
  // UJ-PRICE-20 (2026-12-22): شرائح الوزن كانت بتوصل من الشاشات ككائنات/خريطة/نص JSON، وArray.isArray كان بيرفضها فبتتحفظ فاضية
  // أو بتطلع «[object Object]» للمستخدم. بنوحّد الشكل هنا قبل التحقق وبنخزن أرقام.
  const wt = tierList(b.weight_tiers, 10);
  prev = out.base_tons; out.weight_tiers = wt.map((raw, i) => { const t = Array.isArray(raw) ? { upto: raw[0], pct: raw[1] } : raw; const last = i === wt.length - 1; const open = last && (t.upto === null || t.upto === '' || t.upto === undefined);
    const upto = open ? null : num(t.upto, `شريحة الوزن ${i + 1} (حتى طن)`, 1, 1000); if (upto !== null && upto <= prev) throw bad(`شريحة الوزن ${i + 1}: نهايتها يجب أن تكون أكبر من ${prev} طن`); if (upto !== null) prev = upto;
    return { upto, pct: num(t.pct, `شريحة الوزن ${i + 1} (الزيادة لكل طن)`, 0, 0.2) }; });
  const f = b.fuel || {}; const _fuPrev = (() => { try { return (D.getSettings().pricing || {}).fuel || {}; } catch (e) { return {}; } })();
  out.fuel = { on: !!f.on, price: num(f.price ?? FUEL_REF, 'سعر الوقود (جنيه/لتر)', 0, 1000), ref: FUEL_REF, ref_date: FUEL_REF_DATE };
  // 2026-12-17: وضع السولار — 'whole' (الافتراضي، السلوك القديم) أو 'measured' (تكلفة لترات). الحفظ من غير الحقل بيسيب الحالي.
  out.fuel.mode = (f.mode === 'measured' || f.mode === 'whole') ? f.mode : ((_fuPrev.mode === 'measured' || _fuPrev.mode === 'whole') ? _fuPrev.mode : 'whole');
  { // لتر/١٠٠كم لكل نوع عربية — الرقم الوحيد الذي يحوّل سعر السولار لتكلفة. فاضي = لا قياس، والنظام يرجع للمعامل
    const src = (f.l_per_100 && typeof f.l_per_100 === 'object' && !Array.isArray(f.l_per_100)) ? f.l_per_100 : ((_fuPrev.l_per_100 && typeof _fuPrev.l_per_100 === 'object') ? _fuPrev.l_per_100 : {});
    const map = {}; let n = 0;
    for (const k of Object.keys(src)) { if (n >= 40) break; const name = String(k || '').trim().slice(0, 40); if (!name) continue;
      const raw = src[k]; if (raw === '' || raw == null) continue; const v = num(raw, `لتر/١٠٠كم (${name})`, 0, 200); if (v > 0) { map[name] = Math.round(v * 100) / 100; n++; } }
    out.fuel.l_per_100 = map; }
  // 2026-12-10: مصدر السعر وتاريخه كانوا بيضيعوا مع أي حفظ من الشاشة — بنحافظ عليهم
  { const fu0 = (() => { try { return (D.getSettings().pricing || {}).fuel || {}; } catch (e) { return {}; } })(); const src = (f.source != null ? String(f.source) : String(fu0.source || '')).trim().slice(0, 120); if (src) out.fuel.source = src;
    const up = (f.updated_at != null ? String(f.updated_at) : String(fu0.updated_at || '')).trim().slice(0, 40); if (up) out.fuel.updated_at = up; }   // حقل إدخال واحد — المعامل محسوب
  if (out.fuel.on && !(out.fuel.price > 0)) throw bad('سعر الوقود: اكتب السعر (أكبر من صفر) أو أوقف التعديل');
  const fs = Array.isArray(b.factors) ? b.factors : []; if (fs.length > 12) throw bad('العوامل: 12 عامل بحد أقصى'); const ids = new Set();
  out.factors = fs.map((x, i) => { const name = txt(x.name, `اسم العامل ${i + 1}`, 40); let id = /^[a-z0-9_]{1,24}$/.test(String(x.id || '')) ? String(x.id) : 'f' + Math.random().toString(36).slice(2, 9); while (ids.has(id)) id += 'x'; ids.add(id);
    const ops = Array.isArray(x.options) ? x.options : []; if (!ops.length || ops.length > 30) throw bad(`العامل (${name}): من اختيار واحد إلى 30 اختيار`);
    return { id, name, ask: !!x.ask, options: ops.map((o, j) => { const label = txt(o.label, `العامل (${name}) الاختيار ${j + 1}`, 40); const r = { label, off: !!o.off, mult: num(o.mult ?? 1, `العامل (${name}): المعامل`, 0.1, 10), add: num(o.add ?? 0, `العامل (${name}): الإضافة`, -1e6, 1e6) };
      if (o.mode === 'm3') Object.assign(r, { mode: 'm3', first: num(o.first ?? 15, `${label}: سعر المتر للكيلو الأول`, 0, 1e5), per_km: num(o.per_km ?? 4, `${label}: سعر المتر لكل كيلو بعده`, 0, 1e4), density: num(o.density ?? 1.4, `${label}: الطن في المتر`, 0.1, 5), cap: num(o.cap ?? 20, `${label}: سعة العربية (متر)`, 1, 500) });
      else if (o.mode === 'km') Object.assign(r, { mode: 'km', per_km: num(o.per_km ?? 6, `${label}: سعر الكيلومتر`, 0, 1e4), min: num(o.min ?? 0, `${label}: أقل سعر للنقلة`, 0, 1e7) });   // 2026-12-10: تسعير بالكيلومتر (الجامبو) — لا بالطن
      else if (o.mode === 'ask') r.mode = 'ask'; return r; }) }; });
  { const wf = b.weight_floor || {}; out.weight_floor = { on: wf.on === undefined ? true : !!wf.on, t1_tons: num(wf.t1_tons ?? 30, 'أرضية الوزن: الوزن الأول (طن)', 1, 200), t1_egp: num(wf.t1_egp ?? 0, 'أرضية الوزن: مبلغ الوزن الأول', 0, 1e7), t2_tons: num(wf.t2_tons ?? 50, 'أرضية الوزن: الوزن التاني (طن)', 1, 200), t2_egp: num(wf.t2_egp ?? 0, 'أرضية الوزن: مبلغ الوزن التاني', 0, 1e7), step_tons: num(wf.step_tons ?? 5, 'أرضية الوزن: كل كام طن', 1, 50), step_egp: num(wf.step_egp ?? 0, 'أرضية الوزن: الزيادة لكل خطوة', 0, 1e6) }; if (!(out.weight_floor.t2_tons > out.weight_floor.t1_tons)) throw bad('أرضية الوزن: الوزن الثاني يجب أن يكون أكبر من الأول'); }
  out.min_price = num(b.min_price ?? _defaultMinPrice(), 'أقل سعر', 0, 1e7); out.round_to = num(b.round_to ?? 0, 'التقريب', 0, 500); if (!ROUND_STEPS.includes(out.round_to)) throw bad('التقريب: اختر من القائمة');

  { const rg = b.rough || {}; out.rough = { on: rg.on !== false, pct: num(rg.pct ?? 15, 'زيادة الطريق الوعر %', 0, 100) }; }   // بند 543
  out.spread = num(b.spread ?? _defaultSpread(), 'هامش النطاق', 0, 0.5); out.road_factor = num(b.road_factor ?? 1.25, 'معامل الطريق', 1, 2);
  { const rc = b.road_cost || {}; const _m = (rc.mode === 'on_client') ? 'on_client' : 'included';
    const _c = String(rc.currency || 'EGP').trim().toUpperCase().slice(0, 4);
    out.road_cost = { on: rc.on === true, mode: _m, amount: num(rc.amount ?? 0, 'مصروف الطريق: المبلغ', 0, 1e7), currency: /^[A-Z]{3,4}$/.test(_c) ? _c : 'EGP' }; }
  const rs = Array.isArray(b.routes) ? b.routes : []; if (rs.length > 500) throw bad('المسافات المسجلة: 500 مسار بحد أقصى');
  out.routes = rs.map((r, i) => ({ from: txt(r.from, `المسار ${i + 1} (من)`, 40), to: txt(r.to, `المسار ${i + 1} (إلى)`, 40), km: num(r.km, `المسار ${i + 1} (كم)`, 1, 5000) }));
  const ps = Array.isArray(b.places) ? b.places : []; if (ps.length > 300) throw bad('الأماكن الإضافية: 300 مكان بحد أقصى');
  out.places = ps.map((p, i) => { const name = txt(p.name, `المكان الإضافي ${i + 1} (الاسم)`, 40); return { name, lat: num(p.lat, `المكان (${name}): خط العرض`, 15, 35), lng: num(p.lng, `المكان (${name}): خط الطول`, 20, 40),
    aliases: (Array.isArray(p.aliases) ? p.aliases : String(p.aliases || '').split(/[،,]/)).map(x => String(x).trim()).filter(Boolean).slice(0, 10).map(x => x.slice(0, 40)) }; });
  // ---- 2026-12-07: المحور / السياسة / التكلفة / الهامش / العملات ----
  // القاعدة: أي خانة ليست في الطلب تأخذ قيمتها الحالية (لا الافتراضي)، حتى لا تمسحها شاشة التسعير القديمة
  const cur0 = get(); const frac = (v, l, max) => { const n = num(v, l, 0, max); return n; };
  // KM-FACTOR (قرار محمد ١ يناير ٢٠٢٧): معامل على سعر الكيلومتر — السعر = سعر كيلومتر النوع × المعامل،
  // والأرضية بتتطبق بعد المعامل. افتراضي ١٫٠، ومربوط في شاشة التسعير زي باقي المعاملات.
  out.km_factor = num(b.km_factor ?? cur0.km_factor ?? 1, 'معامل سعر الكيلومتر', 0.1, 10);
  {   // سعر الكيلومتر لكل نوع عربية — settings.pricing.km_by_truck = { 'جامبو جاف': 38.6, 'تريلا مسطح': 93 }
    const src = (b.km_by_truck && typeof b.km_by_truck === 'object' && !Array.isArray(b.km_by_truck)) ? b.km_by_truck
      : ((cur0.km_by_truck && typeof cur0.km_by_truck === 'object') ? cur0.km_by_truck : {});
    const map = {}; const keys = Object.keys(src).slice(0, 60);
    for (const k of keys) { const name = String(k == null ? '' : k).trim().slice(0, 40); if (!name) continue; const v = +src[k]; if (Number.isFinite(v) && v > 0 && v <= 1e5) map[name] = r2(v); }
    out.km_by_truck = map;
  }
  {   // TRUCK-LEN: الطول بالمتر لكل نوع مركبة — إعداد، مفيش قيمة افتراضية مخترعة
    const src = (b.truck_len && typeof b.truck_len === 'object' && !Array.isArray(b.truck_len)) ? b.truck_len
      : ((cur0.truck_len && typeof cur0.truck_len === 'object') ? cur0.truck_len : {});
    const map = {}; const keys = Object.keys(src).slice(0, 60);
    for (const k of keys) { const name = String(k == null ? '' : k).trim().slice(0, 40); if (!name) continue; const v = +src[k]; if (Number.isFinite(v) && v > 0 && v <= 40) map[name] = Math.round(v * 100) / 100; }
    out.truck_len = map;
  }
  const pol = b.policy || {};
  out.policy = {
    increase_pct: 'increase_pct' in pol ? frac(pol.increase_pct ?? 0, 'نسبة الزيادة العامة', 1) : ((cur0.policy || {}).increase_pct || 0),
    max_weight_tons: 'max_weight_tons' in pol ? num(pol.max_weight_tons ?? 0, 'الحد المسموح للوزن (طن)', 0, 200) : ((cur0.policy || {}).max_weight_tons || 0),
    over_limit_pct: 'over_limit_pct' in pol ? frac(pol.over_limit_pct ?? 0, 'نسبة الزيادة لكل طن فوق الحد', 1) : ((cur0.policy || {}).over_limit_pct || 0),
    over_limit_egp: 'over_limit_egp' in pol ? num(pol.over_limit_egp ?? 0, 'جنيه لكل طن فوق الحد', 0, 1e5) : ((cur0.policy || {}).over_limit_egp || 0),
    block_over: 'block_over' in pol ? !!pol.block_over : !!(cur0.policy || {}).block_over };
  // 2026-12-10 (محمد): الحمل المسموح لكل نوع عربية — أي نوع ليس في الطلب يبقى كما هو، والفاضي/الصفر = نرجع للحد الأدنى للفوترة
  { const tcIn = b.truck_cap;
    if (tcIn && typeof tcIn === 'object' && !Array.isArray(tcIn)) {
      const map = {}; let cnt = 0;
      for (const key of Object.keys(tcIn)) { if (cnt >= 60) break; const t = String(key || '').trim().slice(0, 40); if (!t) continue;
        const raw = tcIn[key]; const v = (raw === '' || raw == null) ? 0 : num(raw, `الحمل المسموح (${t})`, 0, 200);
        if (v > 0) { map[t] = Math.round(v * 100) / 100; cnt++; } }
      out.truck_cap = map;
    } else out.truck_cap = (cur0.truck_cap && typeof cur0.truck_cap === 'object' && !Array.isArray(cur0.truck_cap)) ? cur0.truck_cap : {}; }
  // 2026-12-10: clean() كان بيرمي sales_layer (طبقة البيع: العمولة/الإدارية/الستاكينج/الحالات) — أي حفظ من شاشة التسعير
  // كان يرجعها للافتراضي الخاص بـdb.js:251 عند أول ريستارت. نحافظ على الموجود، وأي تعديل آت يتراكب فوقه.
  { const slCur = (cur0.sales_layer && typeof cur0.sales_layer === 'object' && !Array.isArray(cur0.sales_layer)) ? cur0.sales_layer : {};
    const slIn = (b.sales_layer && typeof b.sales_layer === 'object' && !Array.isArray(b.sales_layer)) ? b.sales_layer : {};
    const sl = Object.assign({}, slCur, slIn); if (Object.keys(sl).length) out.sales_layer = sl; }
  const axIn = b.axles || null;
  if (axIn) {
    const ops = Array.isArray(axIn.options) ? axIn.options : [];
    if (!ops.length || ops.length > 12) throw bad('المحاور: من محور واحد لـ 12');
    const seenN = new Set();
    out.axles = { on: !!axIn.on, options: ops.map((o, i) => { const n = Math.trunc(num(o.n, `المحور ${i + 1}: عدد المحاور`, 1, 12)); if (seenN.has(n)) throw bad(`المحاور: الرقم ${n} مكرر`); seenN.add(n);
      return { n, label: txt(o.label ?? `${n} محور`, `المحور ${i + 1}: الاسم`, 40), max_tons: num(o.max_tons ?? 0, `المحور ${i + 1}: الحد المسموح (طن)`, 0, 200), mult: num(o.mult ?? 1, `المحور ${i + 1}: معامل السعر`, 0.1, 10), add: num(o.add ?? 0, `المحور ${i + 1}: إضافة ثابتة`, -1e6, 1e6) }; }) };
  } else out.axles = (cur0.axles && Array.isArray(cur0.axles.options) && cur0.axles.options.length) ? cur0.axles : defaults().axles;
  const cIn = b.cost || null;
  if (cIn) {
    const pk = Array.isArray(cIn.per_km) ? cIn.per_km : [{ upto: null, rate: 0 }];
    if (!pk.length || pk.length > 12) throw bad('تكلفة الكيلومترات: من شريحة واحدة لـ 12');
    let pv = 0;
    const perKm = pk.map((t, i) => { const last = i === pk.length - 1; const open = last && (t.upto === null || t.upto === '' || t.upto === undefined);
      const upto = open ? null : num(t.upto, `تكلفة الشريحة ${i + 1} (حتى كم)`, 1, 10000); if (upto !== null && upto <= pv) throw bad(`تكلفة الشريحة ${i + 1}: نهايتها يجب أن تكون أكبر من ${pv} كم`); if (upto !== null) pv = upto;
      return { upto, rate: num(t.rate ?? 0, `تكلفة الشريحة ${i + 1} (جنيه/كم)`, 0, 1000) }; });
    const tm = {}; const src = (cIn.truck_mult && typeof cIn.truck_mult === 'object') ? cIn.truck_mult : {};
    for (const [k, v] of Object.entries(src)) { const name = String(k).slice(0, 40); const m = num(v, `معامل تكلفة (${name})`, 0.1, 10); if (m !== 1) tm[name] = m; }
    out.cost = { on: !!cIn.on, driver_in: cIn.driver_in === undefined ? true : !!cIn.driver_in, per_km: perKm,
      per_trip: num(cIn.per_trip ?? 0, 'تكلفة ثابتة لكل رحلة', 0, 1e7), per_ton: num(cIn.per_ton ?? 0, 'تكلفة لكل طن', 0, 1e6), truck_mult: tm };
  } else out.cost = (cur0.cost && Array.isArray(cur0.cost.per_km)) ? cur0.cost : defaults().cost;
  // 2026-12-17: بنود التكلفة الأرضية — أي بند ليس في الطلب يأخذ قيمته الحالية (الشاشة القديمة لا تمسحها)
  { const prev = (cur0.cost && typeof cur0.cost === 'object') ? cur0.cost : {}; const bd = (b.cost && typeof b.cost === 'object') ? b.cost : {};
    const n0 = (v, l, mn, mx, d) => { const x = (v === '' || v == null) ? (d == null ? 0 : d) : v; return num(x, l, mn, mx); };
    const cf = (bd.fuel && typeof bd.fuel === 'object') ? bd.fuel : (prev.fuel || {});
    const l100 = {}; const srcL = (cf.l_per_100 && typeof cf.l_per_100 === 'object' && !Array.isArray(cf.l_per_100)) ? cf.l_per_100 : {};
    for (const k of Object.keys(srcL)) { const nm = String(k || '').trim().slice(0, 40); if (!nm) continue; const v = srcL[k]; if (v === '' || v == null) continue; const n = num(v, `لتر/١٠٠كم (${nm})`, 0, 200); if (n > 0) l100[nm] = Math.round(n * 100) / 100; }
    const dr = (bd.driver && typeof bd.driver === 'object') ? bd.driver : (prev.driver || {});
    const mt = (bd.maint && typeof bd.maint === 'object') ? bd.maint : (prev.maint || {});
    const dp = (bd.deprec && typeof bd.deprec === 'object') ? bd.deprec : (prev.deprec || {});
    const tl = (bd.toll && typeof bd.toll === 'object') ? bd.toll : (prev.toll || {});
    const fe = (cf && typeof cf === 'object') ? cf : {};
    out.cost.fuel = { l_per_100: l100,
      l_per_100_empty: n0(fe.l_per_100_empty, 'لتر/١٠٠كم فاضي', 0, 200),
      empty_factor: n0(fe.empty_factor, 'معامل الرجوع الفاضي', 0, 2) };
    out.cost.driver = { per_day: n0(dr.per_day, 'يومية السواق', 0, 100000), km_per_day: n0(dr.km_per_day, 'كم في اليوم للسواق', 1, 2000, 350) };
    out.cost.maint = { per_1000km: n0(mt.per_1000km, 'صيانة لكل ١٠٠٠ كم', 0, 1000000) };
    out.cost.deprec = { per_km: n0(dp.per_km, 'إهلاك لكل كم', 0, 100000) };
    out.cost.toll = { per_km: n0(tl.per_km, 'رسوم طريق لكل كم', 0, 100000), per_trip: n0(tl.per_trip, 'رسوم طريق لكل رحلة', 0, 10000000) };
    out.cost.take_pct = n0((bd.take_pct != null ? bd.take_pct : prev.take_pct), 'عمولة/إداري على السعر', 0, 1);
    out.cost.mult = n0((bd.mult != null ? bd.mult : prev.mult), 'معامل السعر النهائي', 1, 5, 1);
    out.cost.driver_pct = n0((bd.driver_pct != null ? bd.driver_pct : prev.driver_pct), 'نصيب السواق من السعر', 0, 1);
    out.cost.src = String(((bd.src != null ? bd.src : prev.src)) || '').trim().slice(0, 200); }
  const mIn = b.margin || null;
  out.margin = mIn ? { min_pct: frac(mIn.min_pct ?? 0, 'الحد الأدنى للهامش', 1), target_pct: frac(mIn.target_pct ?? 0, 'الهامش المستهدف', 1) } : ((cur0.margin && typeof cur0.margin === 'object') ? cur0.margin : defaults().margin);
  const fxIn = b.fx || null;
  if (fxIn) { const fx = {}; for (const [k, v] of Object.entries(fxIn)) { const c = String(k).toUpperCase().slice(0, 4); if (!/^[A-Z]{3,4}$/.test(c)) throw bad('كود العملة يجب 3 حروف (مثال USD)'); fx[c] = num(v, `سعر صرف ${c}`, 0.000001, 1e6); } out.fx = fx; }
  else out.fx = (cur0.fx && typeof cur0.fx === 'object') ? cur0.fx : {};
  // ---- العطلة (demurrage): كل الأرقام من الطلب، وأي حقل غير آت يأخذ قيمته الحالية ----
  { const dmIn = b.demurrage; const curDm = (cur0.demurrage && Array.isArray(cur0.demurrage.rules)) ? cur0.demurrage : defaults().demurrage;
    if (dmIn && typeof dmIn === 'object' && Array.isArray(dmIn.rules)) {
      if (dmIn.rules.length > 20) throw bad('جدول العطلة: 20 بند بحد أقصى');
      const seen = new Set();
      const rules = dmIn.rules.map((r, i) => {
        const id = /^[a-z0-9_]{1,24}$/.test(String(r.id || '')) ? String(r.id) : 'r' + (i + 1);
        if (seen.has(id)) throw bad(`العطلة: البند ${id} مكرر`); seen.add(id);
        const unit = ['once', 'hour', 'day', 'block6'].includes(r.unit) ? r.unit : 'once';   // 2026-12-21: بلوك ٦ ساعات لازم يعدي من المخزّن كمان مش من الافتراضي بس
        const cur3 = String(r.currency || 'EGP').trim().toUpperCase().slice(0, 4);
        return { id, label: txt(r.label, `العطلة (البند ${i + 1}): الاسم`, 40), match: String(r.match || '').trim().slice(0, 200),
          truck: String(r.truck || '').trim().slice(0, 40),
          free_load_h: num(r.free_load_h ?? 0, `العطلة (${r.label}): سماح التحميل بالساعات`, 0, 240),
          free_unload_h: num(r.free_unload_h ?? 0, `العطلة (${r.label}): سماح التفريغ بالساعات`, 0, 240),
          free_days: num(r.free_days ?? 0, `العطلة (${r.label}): سماح بالأيام`, 0, 120),
          amount: num(r.amount ?? 0, `العطلة (${r.label}): المبلغ`, 0, 1e7), currency: /^[A-Z]{3,4}$/.test(cur3) ? cur3 : 'EGP', unit,
          unsure: ['unit', 'currency', ''].includes(String(r.unsure || '')) ? String(r.unsure || '') : '',
          note: String(r.note || '').trim().slice(0, 120),
          origin: String(r.origin || '').trim().slice(0, 40), origin_free_days: num(r.origin_free_days ?? 0, `العطلة (${r.label}): سماح لو التحميل من ${r.origin || 'مكان تاني'}`, 0, 120) };
      });
      out.demurrage = { on: dmIn.on === undefined ? true : !!dmIn.on, rules, note: String(dmIn.note || '').trim().slice(0, 300) };
    } else out.demurrage = curDm;
  }
  // المعايرة: تُحفظ داخل نفس الإعدادات، وترجع كما هي لو الطلب لم يجئ بها (شاشة التسعير القديمة لا تمسحها)
  { const c = b.calib; if (c && typeof c === 'object' && Array.isArray(c.lines)) { const js = JSON.stringify(c); if (js.length > 150000) throw bad('نتيجة المعايرة أكبر من المسموح — قسم الرحلات على خطوط أقل'); out.calib = c; }
    else out.calib = (cur0.calib && Array.isArray(cur0.calib.lines)) ? cur0.calib : null; }
  { const sm = b.sample || null; const nz = (v) => (v == null || v === '' || !Number.isFinite(+v)) ? null : +v;
    if (sm && typeof sm === 'object') out.sample = { have: nz(sm.have), total: nz(sm.total), missing: nz(sm.missing), source: sm.source == null ? null : String(sm.source).slice(0, 200), set_at: sm.set_at ? String(sm.set_at).slice(0, 40) : null };
    else out.sample = (cur0.sample && typeof cur0.sample === 'object') ? cur0.sample : null; }
  // 2026-12-17: الأسعار المقترحة للطن (صفوف قابلة للتعديل). أي حفظ من غيرها بيسيب الموجود.
  { const pr = (b.proposal && typeof b.proposal === 'object') ? b.proposal : null;
    if (pr) {
      const rows = Array.isArray(pr.rows) ? pr.rows.slice(0, 60).map((r, i) => ({ from: txt(r.from, `الصف ${i + 1}: من`, 40), to: txt(r.to, `الصف ${i + 1}: إلى`, 40),
        km: num(r.km, `الصف ${i + 1}: المسافة`, 1, 5000), per_ton: num(r.per_ton, `الصف ${i + 1}: سعر الطن`, 0, 1e6) })) : [];
      out.proposal = { tons: num(pr.tons ?? 40, 'وزن المقترح (طن)', 1, 200), jumbo_per_ton: num(pr.jumbo_per_ton ?? 0, 'علاوة الجامبو لكل طن', 0, 1e6), note: String(pr.note || '').trim().slice(0, 300), rows };
    } else out.proposal = (cur0.proposal && typeof cur0.proposal === 'object') ? cur0.proposal : d.proposal; }
  out.note = String(b.note ?? '').trim().slice(0, 300);
  return out;
}

// ---------- المسافة ----------
const norm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
// مقارنة أوسع: أرقام عربي→إنجليزي، من غير تشكيل وتطويل، ومن غير كلمة "مدينة"/"محافظة" ولا "ال" في أول الكلمة
const loose = (s) => norm(String(s || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[\u064B-\u0652\u0640]/g, '').replace(/[-_.,،()]/g, ' '))
  .split(' ').filter(w => w && !['مدينه', 'محافظه', 'من', 'مركز'].includes(w)).map(w => w.length > 3 ? w.replace(/^ال/, '') : w).join(' ');
function lev(a, b) { if (a === b) return 0; const m = a.length, n = b.length; if (!m || !n) return m || n; let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }
// كل الأماكن المعروفة: التي أضافتها الإدارة بإحداثياتها + الثابتة + أسماء المسارات المسجلة (من غير إحداثيات)
function allPlaces(cfg) {
  const out = [], seen = new Set(); const push = (name, lat, lng, al) => { const k = norm(name); if (!k || seen.has(k)) return; seen.add(k); out.push({ name, lat, lng, keys: [name, ...(al || [])] }); };
  for (const p of (cfg && cfg.places) || []) push(p.name, p.lat, p.lng, p.aliases);
  for (const p of PLACES) push(p[0], p[1], p[2], ALIASES[p[0]]);
  for (const r of (cfg && cfg.routes) || []) for (const n of [r.from, r.to]) push(n, null, null);
  return out;
}
function placeNames(cfg) { return allPlaces(cfg).map(p => p.name); }
// يلاقي المكان حتى لو مكتوب بشكل مختلف: همزات، ة/ه، "ال"، رقم بدل كلمة، أول الاسم أو جزء منه، أو غلطة إملائية بسيطة
function resolve(cfg, text) {
  // 2026-12-10 (قرار Main): ممنوع المطابقة التقريبية الصامتة. الاسم لازم يطابق بالظبط (أو اسم بديل مسجّل صريح)
  //   أو يبدأ بـ… بشكل وحيد. أي شيء آخر = فشل بصوت عالٍ (unmatched) ولا يُسعَّر على مدينة أخرى.
  const all = allPlaces(cfg); const a = norm(text), l = loose(text); if (!a || !l) return { place: null, suggest: [], unmatched: true };
  let hit = all.find(p => p.keys.some(k => norm(k) === a));
  if (hit) return { place: hit, match: norm(hit.name) === a ? 'exact' : 'alias' };
  hit = all.find(p => p.keys.some(k => loose(k) === l));
  if (hit) return { place: hit, match: norm(hit.name) === a ? 'exact' : 'alias' };
  if (l.length >= 4) { const st = all.filter(p => p.keys.some(k => loose(k).startsWith(l)));
    if (st.length === 1) return { place: st[0], match: 'prefix' };
    if (st.length > 1) return { place: null, suggest: st.slice(0, 5).map(p => p.name), unmatched: true, reason: 'أكتر من مكان بنفس البداية' }; }
  return { place: null, suggest: [], unmatched: true, reason: 'لا مكان بهذا الاسم' };
}
function distance(cfg, from, to) {
  const ra = resolve(cfg, from), rb = resolve(cfg, to); if (!ra.place || !rb.place) return null; const pa = ra.place, pb = rb.place;
  const res = (km, exact) => ({ km, exact, from: pa.name, to: pb.name }); if (pa.name === pb.name) return res(0, true);
  const a = norm(pa.name), b = norm(pb.name);
  const r = (cfg.routes || []).find(x => (norm(x.from) === a && norm(x.to) === b) || (norm(x.from) === b && norm(x.to) === a)); if (r) return res(r.km, true);
  // 2026-12-14 (قرار main): مسافة الطريق الحقيقية من place_distances قبل أي تقدير. لو لا، نقدّر ونعلّمها تقدير.
  const rr = GC.pairKm(pa.name, pb.name);
  if (rr && rr.km > 0) return { km: rr.km, exact: true, minutes: rr.minutes, source: rr.source, from: pa.name, to: pb.name };
  if (pa.lat == null || pb.lat == null) return null;
  const rad = Math.PI / 180, dLat = (pb.lat - pa.lat) * rad, dLng = (pb.lng - pa.lng) * rad; const x = Math.sin(dLat / 2) ** 2 + Math.cos(pa.lat * rad) * Math.cos(pb.lat * rad) * Math.sin(dLng / 2) ** 2;
  const air = 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)); return { km: Math.max(5, Math.round(air * (cfg.road_factor || 1.25) / 5) * 5), exact: false, source: 'estimate', from: pa.name, to: pb.name };
}
// رسالة واضحة عندما لا يكون المكان معروفًا، مع اقتراحات قريبة
function placeError(cfg, from, to) {
  for (const t of [from, to]) { const r = resolve(cfg, t); if (!r.place) return `مش لاقيين "${String(t).trim()}" في قائمة الأماكن.` + (r.suggest && r.suggest.length ? ` تقصد: ${r.suggest.join('، ')}؟` : ' اختار أقرب مدينة من القائمة، أو اكتب المسافة بالكيلومتر.'); }
  return 'المسافة بين هذين المكانين غير مسجلة. اكتب المسافة بالكيلومتر.';
}

// ---------- التكلفة (العربية والسواق) ----------
// أجر السائق جوه حساب العربية (قرار محمد)، فمفيش بند منفصل للسواق في المعادلة.
function costOf(cfg, o) {
  const c = cfg.cost || {}; if (!c.on) return { on: false, total: 0, lines: [], driver_in: c.driver_in !== false };
  const km = Math.max(0, +o.km || 0), tons = Math.max(0, +o.tons || 0); const lines = [];
  let prev = 0, perKm = 0;
  for (let i = 0; i < (c.per_km || []).length; i++) { const t = c.per_km[i]; const last = i === c.per_km.length - 1;
    const end = (t.upto === null || t.upto === undefined || (last && km > t.upto)) ? Infinity : t.upto;
    const seg = Math.max(0, Math.min(km, end) - prev); if (seg > 0) perKm += seg * (+t.rate || 0); prev = (t.upto === null || t.upto === undefined) ? prev : Math.max(prev, t.upto); }
  perKm = r2(perKm); let total = perKm;
  lines.push({ label: 'تكلفة الكيلومترات', detail: `${km} كم`, value: perKm });
  if (+c.per_trip) { total += +c.per_trip; lines.push({ label: 'تكلفة ثابتة للرحلة (تحميل/تنزيل/إشراف)', detail: '', value: r2(total) }); }
  if (+c.per_ton && tons) { total += +c.per_ton * tons; lines.push({ label: `تكلفة الوزن (${r2(tons)} طن × ${c.per_ton})`, detail: '', value: r2(total) }); }
  const tm = (c.truck_mult || {})[o.truck]; if (tm && tm !== 1) { total *= tm; lines.push({ label: `معامل نوع العربية: ${o.truck}`, detail: `× ${tm}`, value: r2(total) }); }
  return { on: true, total: r2(total), lines, driver_in: c.driver_in !== false };
}

// 2026-12-17: التكلفة الأرضية للنقلة — سولار + سواق + صيانة + إهلاك + رسوم طريق + عمولة. كل رقم من الإعدادات، لا رقم في الكود.
function costFloor(cfg, o) {
  const c = cfg.cost || {}; if (!c.on) return null;
  const km = Math.max(0, +o.km || 0), truck = String(o.truck || '');
  const diesel = +((cfg.fuel || {}).price) || 0;
  const l100 = +((((c.fuel || {}).l_per_100) || {})[truck]) || 0;
  const l100e = +(((c.fuel || {}).l_per_100_empty) || 0);
  const ef = Math.max(0, Math.min(2, +(((c.fuel || {}).empty_factor) || 0)));
  const fuel = r2(km * l100 / 100 * diesel);
  const fuelEmpty = r2(km * l100e / 100 * diesel * ef);
  const kmDay = +((c.driver || {}).km_per_day) || 350;
  const days = Math.max(1, Math.ceil(km / kmDay));
  const perDay = +((c.driver || {}).per_day) || 0;
  const driver = r2(days * perDay);
  // الرجوع الفاضي بيدفع نفس بنود الكيلومترات (صيانة/إهلاك/رسوم) على نفس المسافة
  const _legs = 1 + ef;
  const maint = r2(km / 1000 * (+((c.maint || {}).per_1000km) || 0) * _legs);
  const deprec = r2(km * (+((c.deprec || {}).per_km) || 0) * _legs);
  const toll = r2((km * (+((c.toll || {}).per_km) || 0) + (+((c.toll || {}).per_trip) || 0)) * _legs);
  const fixed = r2(+(c.per_trip) || 0);
  const direct = r2(fuel + fuelEmpty + driver + maint + deprec + toll + fixed);
  const tp = Math.min(0.9, Math.max(0, +(c.take_pct) || 0));
  // معامل السعر النهائي (١٫٣٤١ = ١٫١٤ ÷ ٠٫٨٥)
  const mult = (+c.mult > 0) ? +c.mult : (tp > 0 ? +(1 / (1 - tp)).toFixed(4) : 1);
  const floor = r2(direct * mult); const take = r2(floor - direct);
  // السائق نسبة من الناولون، تُخصم من السعر لا من التكلفة
  const dpct = Math.min(0.9, Math.max(0, +(c.driver_pct) || 0));
  const driverCut = r2(floor * dpct); const net = r2(floor - driverCut);
  const lines = [
    { label: 'سولار محمل', detail: `${km} كم × ${l100} لتر/١٠٠كم × ${diesel} ج`, value: fuel },
    { label: 'سولار رجوع فاضي', detail: ef > 0 ? `${km} كم × ${l100e} لتر/١٠٠كم × ${diesel} ج × ${ef}` : 'مقفول', value: fuelEmpty },
    { label: 'سواق', detail: `${days} يوم × ${perDay} ج`, value: driver },
    { label: 'صيانة', detail: `${km} كم`, value: maint },
    { label: 'إهلاك', detail: `${km} كم`, value: deprec },
    { label: 'رسوم طريق', detail: '', value: toll }];
  if (fixed) lines.push({ label: 'تكلفة ثابتة للرحلة', detail: '', value: fixed });
  if (mult !== 1) lines.push({ label: `× ${mult} (هامش + ضريبة)`, detail: '', value: floor });
  else lines.push({ label: `عمولة/إداري ${+(tp * 100).toFixed(1)}%`, detail: '', value: take });
  if (dpct > 0) lines.push({ label: `نصيب السواق ${+(dpct * 100).toFixed(1)}% من الناولون`, detail: 'بيتخصم من السعر', value: -driverCut });
  return { on: true, km, truck, l100, l100e, empty_factor: ef, diesel, days, lines, direct, take_pct: tp, mult, take, floor, driver_pct: dpct, driver_cut: driverCut, net,
    per_km: km > 0 ? r2(floor / km) : null, per_ton: (+o.tons > 0) ? r2(floor / +o.tons) : null, missing: l100 > 0 ? [] : ['لتر/١٠٠كم لهذا النوع'] };
}

// ---------- العطلة (demurrage) ----------
// قاعدة محمد 2026-12-07: لكل بند مدة سماح (ساعات تحميل + ساعات تفريغ + أيام)، وبعدها مبلغ ثابت أو لكل ساعة/يوم.
// العدّ من وقت التحميل الفعلي حتى وقت التفريغ الفعلي (ولو لم يفرّغ بعد، نحسب حتى الآن ونعلّمها «مبدئي»).
const dtParse = (v) => { if (v == null || v === '') return null; const t = typeof v === 'number' ? v : Date.parse(String(v)); return Number.isFinite(t) ? t : null; };
function dtRuleFor(cfg, o) {
  const dm = cfg.demurrage || {}; const rules = Array.isArray(dm.rules) ? dm.rules : [];
  if (o && o.rule_id) { const hit = rules.find(r => r.id === o.rule_id); if (hit) return hit; }
  const truck = loose(o && o.truck);
  const hay = [o && o.country, o && o.to, o && o.place].filter(Boolean).map(x => loose(x)).join(' ');
  const isLocal = (r) => { const t = String(r.match || '').split(/[،,\/]/).map(x => loose(x)).filter(Boolean); return t.includes('محلي') || t.includes('local'); };
  // ١) بند فيه نوع عربية (مثل محلي/براد) ويطابق النوع ٢) بند يطابق الدولة/المكان ٣) بند «محلي» الذي نوعه فاضي أو مطابق
  const SYN = { 'براد': ['براد', 'مبرده', 'مبردة', 'ريفير'], 'فرش': ['فرش', 'سطحة', 'سطوح'] };
  const truckWords = (t) => { const w = loose(t).split(' ').filter(Boolean); const out = new Set(w); for (const [k, v] of Object.entries(SYN)) if (w.includes(loose(k))) for (const x of v) out.add(loose(x)); return [...out]; };
  const truckHit = rules.find(r => { if (!r.truck || !truck) return false;
    const hit = truckWords(r.truck).some(w => w && truck.includes(w)) || loose(r.truck).split(' ').filter(Boolean).some(w => (SYN[w] || [w]).some(x => truck.includes(loose(x))));
    if (!hit) return false;
    return isLocal(r) || !String(r.match || '').trim() || String(r.match).split(/[،,\/]/).map(x => loose(x)).some(t => t && hay.includes(t)); });
  if (truckHit) return truckHit;
  let best = null;
  for (const r of rules) { if (isLocal(r)) continue; const toks = String(r.match || '').split(/[،,\/]/).map(x => loose(x)).filter(Boolean); if (toks.some(t => t && hay.includes(t))) { best = r; break; } }
  if (best) return best;
  const locals = rules.filter(isLocal);
  return locals.find(r => !r.truck) || locals[0] || rules[0] || null;
}
function demurrageOf(cfg, o) {
  o = o || {}; const dm = cfg.demurrage || {}; if (!dm.on) return { on: false };
  // استثناء مكتوب على الطلب بيطغى على الافتراضي (نص حر + رقم)
  const exAmt = (o.exception_amount === '' || o.exception_amount == null) ? null : +o.exception_amount;
  const exTxt = String(o.exception_text || '').trim();
  if (exAmt != null && Number.isFinite(exAmt) && exAmt >= 0) {
    const exCur = String(o.exception_currency || 'EGP').toUpperCase().slice(0, 4);
    const loadAt0 = dtParse(o.load_at), unloadAt0 = dtParse(o.unload_at);
    const hours0 = loadAt0 ? r2(((unloadAt0 || Date.now()) - loadAt0) / 3600000) : null;
    return { on: true, rule_id: 'exception', label: 'استثناء على الطلب', currency: exCur, unit: 'once', amount_rate: exAmt,
      amount: exAmt, hours: hours0, days: hours0 == null ? null : r2(hours0 / 24), over_hours: null, free_hours: null, free_days: null,
      exception: exTxt || null, provisional: !unloadAt0, basis: unloadAt0 ? 'وقت التفريغ الفعلي' : 'حتى الآن (لم يُفرّغ بعد)', missing: [] };
  }
  const r = dtRuleFor(cfg, o); if (!r) return { on: true, rule: null, missing: ['لا بند عطلة مطابق في الإعدادات'] };
  const loadAt = dtParse(o.load_at), unloadAt = dtParse(o.unload_at);
  const fromOrigin = !!(r.origin && o.from && loose(o.from) === loose(r.origin));
  const freeDays = fromOrigin ? +r.origin_free_days || 0 : +r.free_days || 0;
  const freeH = (+r.free_load_h || 0) + (+r.free_unload_h || 0) + freeDays * 24;
  const base = { on: true, rule_id: r.id, label: r.label, currency: r.currency, unit: r.unit, amount_rate: +r.amount || 0, free_hours: r2(freeH), free_days: freeDays, from_origin: fromOrigin ? r.origin : null, missing: [] };
  if (!loadAt) return Object.assign(base, { missing: ['وقت التحميل الفعلي'], amount: null, hours: null, over_hours: null, provisional: true });
  const endAt = unloadAt || Date.now(); const hours = r2((endAt - loadAt) / 3600000); const over = r2(hours - freeH);
  const units = over > 0 ? (r.unit === 'hour' ? Math.ceil(over - 1e-9) : r.unit === 'day' ? Math.ceil(over / 24 - 1e-9) : r.unit === 'block6' ? Math.ceil(over / 6 - 1e-9) : 1) : 0;   // 2026-12-21 (قرار محمد): بلوك ٦ ساعات — أي جزء من البلوك = بلوك كامل
  return Object.assign(base, { hours, days: r2(hours / 24), over_hours: over > 0 ? over : 0, units, amount: r2(units * (+r.amount || 0)), provisional: !unloadAt, basis: unloadAt ? 'وقت التفريغ الفعلي' : 'حتى الآن (لم يُفرّغ بعد)' });
}
// سطر نصي واضح يتحط في عرض السعر وصفحة الطلب قبل الموافقة
function demurrageTerms(cfg, o) {
  const dm = cfg.demurrage || {}; if (!dm.on) return '';
  o = o || {};
  const exAmt = (o.exception_amount === '' || o.exception_amount == null) ? null : +o.exception_amount;
  if (exAmt != null && Number.isFinite(exAmt)) { const t = String(o.exception_text || '').trim();
    return `العطلة (استثناء متفق عليه على الطلب): ${t ? t + ' — ' : ''}${exAmt} ${String(o.exception_currency || 'EGP').toUpperCase()}`; }
  const r = dtRuleFor(cfg, o); if (!r) return '';
  const parts = []; const hw = (n) => n === 1 ? 'ساعة' : n === 2 ? 'ساعتين' : `${n} ساعات`; const DW_W = { 11: 'أحد عشر', 12: 'اثنا عشر', 13: 'ثلاثة عشر', 14: 'أربعة عشر', 15: 'خمسة عشر', 16: 'ستة عشر', 17: 'سبعة عشر', 18: 'ثمانية عشر', 19: 'تسعة عشر', 20: 'عشرون' };
  // 2026-12-18 (بند ٥٦٦، قرار main): فوق ١٠ أيام تتكتب بالفصحى — «بعد خمسة عشر يومًا» مش «بعد 15 أيام»
  const dw = (n) => n === 1 ? 'يوم' : n === 2 ? 'يومين' : (n >= 11 ? `${DW_W[n] || n} يومًا` : `${n} أيام`);
  if (+r.free_load_h) parts.push(hw(+r.free_load_h) + ' تحميل');
  if (+r.free_unload_h) parts.push(hw(+r.free_unload_h) + ' تفريغ');
  if (+r.free_days) parts.push(dw(+r.free_days) + ' من التحميل');
  const free = parts.length ? parts.join(' + ') + ' مجانًا' : 'من أول يوم';
  const unitTxt = r.unit === 'hour' ? 'لكل ساعة' : r.unit === 'day' ? 'لكل يوم' : r.unit === 'block6' ? 'لكل بلوك ٦ ساعات' : 'مرة واحدة';
  let txt = `العطلة (${r.label}): ${free}، وبعدها ${r.amount} ${r.currency} ${unitTxt}`;
  if (r.origin && +r.origin_free_days) txt += ` (ولو التحميل من ${r.origin}: ${dw(+r.origin_free_days)} بس)`;
  if (r.unsure === 'unit') txt += ' — وحدة الحساب (ساعة/يوم) ما زالت قيد التأكيد';
  if (r.unsure === 'currency') txt += ' — عملة المبلغ ما زالت قيد التأكيد';
  return txt;
}

// سطر الشروط الافتراضية للعطلة (بيتطبع في عرض السعر والبوليصة) — مبني من نفس جدول الإعدادات
// 2026-12-21 (بند 411 — قرار محمد): النص المطبوع لازم يقول كمان «مين يتحمل العطلة» و«إزاي بيتحسب كسر المدة».
function demurrageDefaultsText(cfg, opts) {
  const dm = cfg.demurrage || {}; if (!dm.on) return '';
  const o = opts || {};
  const _bearer = String(o.bearer || '').trim() || 'حسب الاتفاق';
  const _blockH = +(o.blockHours || 6) || 6;
  const rules = Array.isArray(dm.rules) ? dm.rules : []; if (!rules.length) return '';
  const hw = (n) => n === 1 ? 'ساعة' : n === 2 ? 'ساعتين' : `${n} ساعات`; const DW_W2 = { 11: 'أحد عشر', 12: 'اثنا عشر', 13: 'ثلاثة عشر', 14: 'أربعة عشر', 15: 'خمسة عشر', 16: 'ستة عشر', 17: 'سبعة عشر', 18: 'ثمانية عشر', 19: 'تسعة عشر', 20: 'عشرون' }; const dw = (n) => n === 1 ? 'يوم' : n === 2 ? 'يومين' : (n >= 11 ? `${DW_W2[n] || n} يومًا` : `${n} أيام`);
  const freeOf = (r) => { const p = []; if (+r.free_load_h) p.push(hw(+r.free_load_h) + ' تحميل'); if (+r.free_unload_h) p.push(hw(+r.free_unload_h) + ' تفريغ'); if (+r.free_days) p.push(dw(+r.free_days) + ' من التحميل'); return p.length ? ' بعد ' + p.join(' + ') : ''; };
  const unitTxt = (r) => r.unit === 'hour' ? ' لكل ساعة' : r.unit === 'day' ? ' لكل يوم' : r.unit === 'block6' ? ' لكل بلوك ٦ ساعات' : '';
  const parts = rules.map(r => `${r.label}: ${r.amount} ${r.currency}${unitTxt(r)}${freeOf(r)}` + (r.origin && +r.origin_free_days ? ` (${dw(+r.origin_free_days)} لو التحميل من ${r.origin})` : ''));
  const _hw = (n) => n === 1 ? 'ساعة' : n === 2 ? 'ساعتين' : `${n} ساعات`;
  return 'العطلة (غرامة التأخير): ' + parts.join(' · ') + '.'
    + ` مين يتحملها: ${_bearer}.`
    + ` احتساب كسر المدة: كل ${_hw(_blockH)} أو جزء منها يحسب كتلة كاملة.`
    + ' أي استثناء يُكتب على الطلب ويطغى على الافتراضي.';
}

// حمولة العربية: من إعدادات «الحد الأدنى للفوترة» لكل نوع، وإلا الوزن الأساسي للجدول
function capKey(s) { return String(s || '').trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' '); }
function capacityOf(cfg, label, opts) {
  // H11 (قرار main 2026-12-16): مصدر واحد للحمل — نوع العربية من truckcap.js. لا override من الإعدادات ولا base_tons.
  //   النوع غير المسعَّر (رأس · نقل ربع) أو المجهول يرجع 0، والنداء يرفض.
  const cap = require('./truckcap').capacityTon(label, opts || null);
  return cap > 0 ? cap : 0;
}

// 2026-12-17: لتر/١٠٠كم لنوع العربية — من الإعدادات، وإلا من كشوف الوقود الحقيقية لنفس العربية (fuel_statements)
function fuelL100Of(cfg, truckLabel, truckId) {
  const m = ((cfg.fuel || {}).l_per_100) || {};
  const v = +m[String(truckLabel || '').trim()];
  if (v > 0) return v;
  if (truckId) { try { const r = D.db.prepare('SELECT l_per_100 FROM fuel_statements WHERE truck=? AND l_per_100>0 ORDER BY month DESC LIMIT 1').get(String(truckId)); if (r && +r.l_per_100 > 0) return +r.l_per_100; } catch (e) {} }
  return 0;
}

// ---------- الحساب ----------
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

// ============================================================================
// PRICE-BASIS-REJECTED-1222 (قرار محمد ١ يناير ٢٠٢٧ — نُفّذ بأمر main):
//   أساس سعر المسافة = (سعر الطن × الحمولة) ÷ المسافة. الـ٣٨٫٦ ج/كم الثابت اتشال لأنه كان
//   بينزّل السعر لأقل من الربع تحت ٣٠٠ كم (وسيط البيع الفعلي ١٠٠–١٥٠ كم = ١٧٬٥٠٠ ج مقابل ٣٬٨٦٠).
//   الأرضية ٢٬٧٠٠ ج تفضل زي ما هي — تحت الأرضية السعر = الأرضية.
//   نفس القاعدة للجامبو (PRICE-JUMBO-PER-KM): الطول/النوع بيغيّروا سعر الطن والحمولة، مش المعادلة.
// ============================================================================
const KM_FLOOR = 2700;   // أرضية سعر أي نقلة على أساس المسافة (قرار محمد — ١ يناير ٢٠٢٧)
function kmBasis(input) {
  const x = input || {};
  const km = +x.km, floor = x.floor == null ? KM_FLOOR : +x.floor;
  if (!(km > 0)) throw bad('أساس المسافة: المسافة لازم تكون أكبر من صفر.');
  // (٢) سعر الكيلومتر لكل نوع عربية — settings.pricing.km_by_truck = { 'جامبو جاف': 38.6, 'تريلا مسطح': 93 }
  //     محمد ١ يناير ٢٠٢٧: لكل نوع سعره، والمعادلة تحت تبقى **احتياطي** للنوع اللي مالهوش سعر.
  const rates = (x.rates && typeof x.rates === 'object') ? x.rates : (() => { try { const c = get(); return (c && c.km_by_truck) || {}; } catch (e) { return {}; } })();
  const tt = String(x.truck_type == null ? '' : x.truck_type).trim();
  const rate = tt ? +rates[tt] : 0;
  let raw, basis;
  const factor = x.factor == null ? (() => { try { const c = get(); const v = +((c && c.km_factor)); return Number.isFinite(v) && v > 0 ? v : 1; } catch (e) { return 1; } })() : +x.factor;
  const effRate = (Number.isFinite(rate) && rate > 0) ? r2(rate * (Number.isFinite(factor) && factor > 0 ? factor : 1)) : 0;
  if (effRate > 0) { raw = r2(effRate * km); basis = 'km_by_truck'; }
  else {
    const tons = +x.tons, perTon = +x.per_ton;
    if (!(tons > 0)) throw bad('أساس المسافة: الحمولة لازم تكون أكبر من صفر.');
    if (!(perTon > 0)) throw bad('أساس المسافة: سعر الطن لازم يكون أكبر من صفر.');
    raw = r2(perTon * tons);                 // الاحتياطي: سعر النقلة من سعر الطن × الحمولة
    basis = 'formula';
  }
  const total = Math.max(floor, raw);        // الأرضية ترفع، ماتنزّلش
  return { km: r2(km), truck_type: tt || null, rate: basis === 'km_by_truck' ? rate : null, factor: Number.isFinite(factor) && factor > 0 ? factor : 1, eff_rate: basis === 'km_by_truck' ? effRate : null, basis: basis,
    raw: raw, floor: floor, total: r2(total), per_km: r2(total / km), floored: raw < floor };
}
// بند 543: تقريب المبالغ لأقرب خطوة (٥٠٠ جنيه افتراضيًا) — نفس الدالة بتستخدم في العرض والفاتورة
function roundMoney(v, step) { const s = (step === undefined || step === null || step === '') ? 500 : +step; if (!(s > 0)) return r2(v); return Math.round((+v || 0) / s) * s; }
function quote(cfg, input, bad) {
  const posNum = (v, l, max) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? +v : NaN); if (!Number.isFinite(n) || n <= 0 || n > max) throw bad(`${l}: اكتب رقم أكبر من صفر`); return n; };
  const tons = posNum(input.tons, 'الوزن بالطن', 1000);
  let kmIn, exact = true, auto = false, from, to;
  if (input.km !== undefined && input.km !== null && input.km !== '') kmIn = posNum(input.km, 'المسافة بالكيلومتر', 10000);
  else { const d = distance(cfg, input.from, input.to); if (!d) throw bad(String(input.from || '').trim() && String(input.to || '').trim() ? placeError(cfg, input.from, input.to) : 'اكتب المسافة بالكيلومتر، أو اختر مكان التحميل ومكان التسليم من القائمة'); if (!(d.km > 0)) throw bad('مكان التحميل ومكان التسليم يجب أن يكونوا مختلفين'); kmIn = d.km; exact = d.exact; auto = true; from = d.from; to = d.to; }
  const km = Math.max(kmIn, cfg.min_km || 0); const lines = [];
  // الاختيارات (نوع الشاحنة...): بعضها له طريقة حساب خاصة (القلاب بالمتر المكعب) أو سعره بعد المعاينة
  const choices = input.choices && typeof input.choices === 'object' ? input.choices : {};
  // 2026-12-10: نقدر نبعت نوع العربية بالاسم (من شاشة النقلة) بدل رقم الاختيار — نفس النتيجة، والواجهة متبعتش أرقام
  if (input.truck_type && choices.truck === undefined) { const _tf0 = (cfg.factors || []).find(f => f.id === 'truck'); const _nm0 = (x) => String(x || '').trim();
    const _ix0 = _tf0 ? (_tf0.options || []).findIndex(o => _nm0(o.label) === _nm0(input.truck_type)) : -1;
    if (_ix0 < 0) throw bad('نوع العربية «' + String(input.truck_type) + '» غير موجود في قائمة التسعير — اختر نوعًا مسعّرًا من القائمة.');
    choices.truck = _ix0; }
  const picked = {}; let special = null;
  for (const f of cfg.factors || []) { let ix = 0; if (f.ask && choices[f.id] !== undefined) { ix = Math.trunc(+choices[f.id]); if (!(ix >= 0 && ix < f.options.length)) throw bad(`${f.name}: اختيار غير صحيح`); } picked[f.id] = ix; const o = f.options[ix]; if (o && o.off) throw bad(`${f.name}: «${o.label}» غير متاح الآن — اختر نوعًا آخر`); if (o.mode && !special) special = o; }
  const _tkf = (cfg.factors || []).find(f => f.id === 'truck') || {}; const _tLabel = _tkf.options ? String((_tkf.options[picked.truck] || {}).label || '') : '';
  let _rated = 0;
  if (input.truck) { try { const _tr0 = D.getRow('trucks', String(input.truck)); _rated = require('./truckcap').ratedOf(_tr0); } catch (e) {} }
  let cap = _rated > 0 ? _rated : capacityOf(cfg, _tLabel);
  // PRICING-MARKET-PRESSURE-FACTOR (أمر main ١ يناير ٢٠٢٧): معامل ضغط السوق لكل نوع عربية.
  //   settings.pricing.market_by_truck = { 'تريلا': 1.08, 'جامبو': 0.95 } — أي نوع مش مذكور = ١.
  //   بيتطبّق على السعر بعد حساب المعامل العام، ومابيغيّرش أي رقم تاني في التوزيع.
  const _mktByTruck = (() => { try { const m = ((cfg || {}).market_by_truck) || {}; const v = +m[String(_tLabel || '').trim()]; return Number.isFinite(v) && v > 0 ? v : 1; } catch (e) { return 1; } })();
  // OFFERS-TRUCK-TYPE-EMPTY (قرار محمد ١ يناير ٢٠٢٧): الفاضي «حالة» مش خطأ — التسعير بيمشي بتحذير
  //   وطلب تحديد النوع، مش يرفض. النوع المكتوب وغير المسعّر يفضل يترفض برسالته.
  // النوع الفاضي على **العرض** نفسه (مش اللي القائمة بتحطه افتراضي) — ده اللي بيتحذّر عليه
  const _blankTruckType = !String(input.truck_type || input.truck || '').trim();
  let _needTruckType = _blankTruckType;   // الفاضي = اطلب التحديد + تحذير، مش رفض
  if (!(cap > 0)) {
    if (_blankTruckType) { cap = +(cfg.base_tons || 30) || 30; }
    else throw bad('نوع العربية «' + String(_tLabel || input.truck_type || input.truck || '') + '» غير مسعّر — اختر نوعًا من القائمة المسعّرة.');
  }
  const trucks = Math.max(1, Math.ceil(tons / cap));
  // 2026-12-10 (Main): الحمولة المرخصة للعربية نفسها (لو النقلة متعينة على عربية) هي المرجع الأول للتنبيه — أدق من أي جدول
  let _licTons = 0, _licCode = '';
  if (input.truck) { try { const _tr = D.getRow('trucks', String(input.truck)); const _capT = require('./truckcap').ratedOf(_tr); if (_capT > 0) { _licTons = _capT; _licCode = String(_tr.code || input.truck); } } catch (e) {} }   // 2026-12-09: حمولة أكبر من العربية = أكتر من عربية
  if (special && special.mode === 'ask') return { from, to, km: kmIn, km_charged: km, km_exact: exact, km_auto: auto, tons, on_request: true, label: special.label, picked, note: 'السعر بيتحدد بعد معاينة الحمولة والطريق. ابعتلنا التفاصيل على واتساب وهنرد عليك بسرعة.' };
  let prev = 0, perTon = 0, price, base; const slabs = []; let _rough = null;   // بند 543: تفاصيل زيادة الطريق الوعر (لو فيه)
  if (special && special.mode === 'm3') { const m3 = r2(tons / special.density); if (m3 > special.cap) throw bad(`الحمولة (${m3} متر مكعب تقريباً) أكبر من سعة ${special.label} (${special.cap} متر = حوالي ${r2(special.cap * special.density)} طن). اختار عربية أكبر أو قسّمها على أكتر من نقلة.`);
    const perM3 = r2(special.first + special.per_km * Math.max(0, km - 1)); base = r2(perM3 * m3); price = base;
    lines.push({ label: 'سعر المتر المكعب', detail: `${special.first} أول كيلو + ${special.per_km} × ${r2(Math.max(0, km - 1))} كم`, value: perM3 }); lines.push({ label: `عدد الأمتار (${tons} طن ÷ ${special.density})`, detail: `${perM3} × ${m3} متر`, value: base });
  } else if (special && special.mode === 'km') {   // 2026-12-10: الجامبو بالكيلومتر — السعر = كم × سعر الكيلومتر، وبأقل سعر للنقلة
    const raw = r2(km * special.per_km); price = r2(Math.max(+special.min || 0, raw)); base = raw;
    lines.push({ label: 'سعر الكيلومتر', detail: `${special.per_km} × ${km} كم`, value: raw });
    if (price > raw) lines.push({ label: 'أقل سعر للنقلة', detail: `${special.min}`, value: price });
    if (trucks > 1) { price = r2(price * trucks); lines.push({ label: `الحمولة أكبر من سعة ${_tLabel || special.label} (${r2(cap)} طن)`, detail: `${trucks} عربية`, value: price }); }
  } else {
  // شرائح المسافة التصاعدية
  cfg.tiers.forEach((t, i) => { const last = i === cfg.tiers.length - 1; const end = t.upto === null || (last && km > t.upto) ? Infinity : t.upto; const seg = Math.max(0, Math.min(km, end) - prev);
    if (seg > 0) { const amt = seg * t.rate; perTon += amt; slabs.push({ from: prev, to: Math.min(km, end), km: seg, rate: t.rate, amount: r2(amt) }); } prev = t.upto === null ? prev : Math.max(prev, t.upto); });
  perTon = r2(perTon);
  // بند 543 (قرار محمد ١٨ ديسمبر ٢٠٢٦): الطريق الوعر +١٥٪ على كيلومتراته بس.
  // rough_km = عدد الكيلومترات الوعرة في الطريق، وبتتوزّع بنسبة طولها من الرحلة على شرائح المسافة،
  // فالزيادة بتتحسب على تكلفة كيلومتراتها هي بس — مش على السعر كله (road_factor فضل لمسافة الطريق العامة).
  const _roughKm = Math.max(0, Math.min(km, +input.rough_km || 0));
  if (_roughKm > 0 && cfg.rough && cfg.rough.on) {
    const _pct = +cfg.rough.pct || 0;
    if (_pct > 0) { const _share = _roughKm / km, _amt = r2(perTon * _pct / 100 * _share);
      if (_amt > 0) { perTon = r2(perTon + _amt); _rough = { km: r2(_roughKm), pct: _pct, amount_per_ton: _amt, share: +_share.toFixed(6) };
        lines.push({ label: `طريق وعر: ${r2(_roughKm)} كم من ${km} كم`, detail: `+${_pct}% على كيلومتراتها بس (${_amt} جنيه/طن)`, value: perTon }); } }
  }
  base = r2(perTon * cap);
  // معامل الوزن
  let wf = 1; const extra = Math.max(0, tons - cap);
  if (extra > 0) { let p = cap; cfg.weight_tiers.forEach((t, i) => { const last = i === cfg.weight_tiers.length - 1; const end = t.upto === null || (last && tons > t.upto) ? Infinity : t.upto; const seg = Math.max(0, Math.min(tons, end) - p); if (seg > 0) wf += seg * t.pct; p = t.upto === null ? p : Math.max(p, t.upto); }); }
  price = base * wf;
  const _mtmRaw = (() => { try { const k = D.getSettings().pricing_multi_truck_mode; if (k) return String(k); } catch (e) {} return String(cfg.multi_truck_mode || ''); })();
  const _mtm = _mtmRaw === 'full' || _mtmRaw === 'max' ? _mtmRaw : 'tons';
  if (trucks > 1) { const _byTons = r2(perTon * tons), _byTrucks = r2(base * trucks); price = _mtm === 'full' ? _byTrucks : _mtm === 'max' ? Math.max(_byTons, _byTrucks) : _byTons; lines.push({ label: `الوزن ${r2(tons)} طن أكبر من حمولة ${_tLabel || 'العربية'} (${r2(cap)} طن)`, detail: `${trucks} عربية — السعر بالطن × ${r2(tons)}`, value: r2(price) }); }   // 2026-12-09: فوق الحمولة بيتحاسب بالطن (ما يعادل عدد العربيات) بدل سعر عربية واحدة
  lines.push({ label: 'سعر الطن من شرائح المسافة', detail: `${km} كم`, value: perTon }); lines.push({ label: `السعر عند الوزن الأساسي (${r2(cap)} طن)`, detail: `${perTon} × ${r2(cap)}`, value: base });
  if (wf !== 1) lines.push({ label: `زيادة الوزن (${r2(extra)} طن فوق الأساسي)`, detail: `× ${+wf.toFixed(4)}`, value: r2(price) });
  }
  // السولار: وضع «مقاس» = كم × لتر/١٠٠كم × (سعر السولار − المرجع) — تكلفة من التشغيل. غير ذلك المعامل القديم على السعر كله.
  const fu = cfg.fuel || {}; let _fuelMeasured = null;
  const _l100 = (fu.on && fu.mode === 'measured') ? fuelL100Of(cfg, _tLabel, input.truck) : 0;
  if (_l100 > 0 && +fu.price > 0) {
    const _liters = r2(km * _l100 / 100), _delta = +(+fu.price - FUEL_REF).toFixed(2), _sur = r2(_liters * _delta);
    if (Math.abs(_sur) >= 0.01) { price += _sur; lines.push({ label: `وقود مقاس: ${_liters} لتر × ${_delta} ج`, detail: `${_l100} لتر/١٠٠كم × ${km} كم`, value: r2(price) }); }
    _fuelMeasured = { l100: _l100, liters: _liters, delta: _delta, surcharge: _sur, ref: FUEL_REF, price: +fu.price };
  } else {
    //     المعامل = السعر الحالي ÷ FUEL_REF — محسوب من fuel-ref.js، لا حقل يدوي
    const ff = (fu.on && +fu.price > 0) ? (+fu.price / FUEL_REF) : 1;
    if (ff !== 1) { price *= ff; lines.push({ label: `زيادة الوقود ${+((ff - 1) * 100).toFixed(2)}%`, detail: `الوقود ${+fu.price} بدل ${FUEL_REF} — المعامل × ${+ff.toFixed(4)}`, value: r2(price) }); }
  }
  // باقي العوامل
  let adds = 0;
  for (const f of cfg.factors || []) { const o = f.options[picked[f.id]]; if (o === special) continue; if (o.mult !== 1) { price *= o.mult; lines.push({ label: `${f.name}: ${o.label}`, detail: `× ${o.mult}`, value: r2(price) }); } if (o.add) { adds += o.add; lines.push({ label: `${f.name}: ${o.label}`, detail: `${o.add > 0 ? '+' : '−'} ${Math.abs(o.add)} جنيه`, value: r2(price + adds) }); } }
  price += adds;
  if (!(special && special.mode === 'km')) { const _flU = floorFor(cfg, cap); const _fl = _flU * trucks; if (_fl > 0 && price < _fl) { price = _fl; lines.push({ label: 'أرضية الوزن (حد أدنى)', detail: `${r2(tons)} طن`, value: r2(price) }); } }   // 2026-12-10: أرضية الوزن للطن — الجامبو بالكيلومتر ليس داخلًا فيها   // جدول 380: الأرضية حد أدنى — لا تُضاف
  if (cfg.min_price > 0 && price < cfg.min_price) { price = cfg.min_price; lines.push({ label: 'أقل سعر للرحلة', detail: '', value: r2(price) }); }
  // ---- المحور / الحد المسموح / نسبة الزيادة (كلها من الإعدادات) ----
  const policy = cfg.policy || {}; let axleN = null, axleRow = null;
  if (input.axles !== undefined && input.axles !== null && input.axles !== '') {
    axleN = Math.trunc(+input.axles);
    if (!(axleN >= 1 && axleN <= 12)) throw bad('عدد المحاور: اكتب رقم من 1 لـ 12');
    axleRow = ((cfg.axles || {}).options || []).find(o => +o.n === axleN) || null;
    if ((cfg.axles || {}).on && !axleRow) throw bad(`عدد المحاور (${axleN}) غير معرّف في الإعدادات. اختر من القائمة أو أضفه في شاشة الإعدادات.`);
    if (axleRow) {
      if (+axleRow.mult !== 1) { price *= +axleRow.mult; lines.push({ label: `المحور: ${axleRow.label}`, detail: `× ${axleRow.mult}`, value: r2(price) }); }
      if (+axleRow.add) { price += +axleRow.add; lines.push({ label: `المحور: ${axleRow.label}`, detail: `${+axleRow.add > 0 ? '+' : '−'} ${Math.abs(+axleRow.add)} جنيه`, value: r2(price) }); }
    }
  }
  // ٢٢ ديسمبر ٢٠٢٦ (قرار محمد): صف محور موجود بحد = ٠ معناه «الحد مش متقرر»، مش «بلا حد».
  // الواجهة بتشيل الصف (publicOptions بتفلتر max_tons>0)، فالسيرفر لازم ينبّه بدل ما يعدّي بصمت.
  const limitUnknown = !!(axleRow && !(+axleRow.max_tons > 0));
  const maxTons = (axleRow && +axleRow.max_tons > 0) ? +axleRow.max_tons : (+policy.max_weight_tons > 0 ? +policy.max_weight_tons : 0);
  if (maxTons > 0 && tons > maxTons) {
    const over = r2(tons - maxTons), why = axleRow ? ` لـ${axleRow.label}` : '';
    if (policy.block_over) throw bad(`الوزن ${r2(tons)} طن أكبر من الحد المسموح ${maxTons} طن${why}. قلّل الحمولة أو غيّر العربية.`);
    if (+policy.over_limit_pct > 0) { const f = 1 + over * +policy.over_limit_pct; price *= f; lines.push({ label: `زيادة فوق الحد المسموح (${over} طن)`, detail: `× ${+f.toFixed(4)}`, value: r2(price) }); }
    if (+policy.over_limit_egp > 0) { const amt = over * +policy.over_limit_egp; price += amt; lines.push({ label: `رسم الأوزان فوق الحد (${over} طن × ${policy.over_limit_egp})`, detail: `+ ${r2(amt)} جنيه`, value: r2(price) }); }
  }
  if (+policy.increase_pct > 0) { const f = 1 + +policy.increase_pct; price *= f; lines.push({ label: 'نسبة الزيادة العامة', detail: `× ${+f.toFixed(4)}`, value: r2(price) }); }
  const step = cfg.round_to || 0; const rnd = (v) => step > 0 ? Math.round(v / step) * step : r2(v); const total = rnd(Math.max(0, price));
  const sp = cfg.spread || 0; const _chgTons = special ? tons : Math.max(tons, cap); const out = { from, to, km: kmIn, km_charged: km, km_exact: exact, km_auto: auto, tons, tons_charged: _chgTons, price: total, per_ton: r2(total / _chgTons), exact_price: r2(price), picked, trucks, truck_capacity: r2(cap), note: cfg.note || '' };
  // 2026-12-10 (محمد): تنبيه — لا منع — الحمل المسموح يُحدد بعدد المحاور أولًا (قانوني)، وإلا سعة نوع العربية
  { // الترتيب (قرار Main): الحمولة المرخصة للعربية ← الحد بعدد المحاور ← سعة نوع العربية
    const _ref = _licTons > 0 ? { tons: _licTons, label: ('العربية ' + (_licCode || input.truck)), basis: 'license', why: 'الحمولة المرخصة' }
              : (maxTons > 0 ? { tons: maxTons, label: (axleRow ? axleRow.label : `${axleN} محور`), basis: 'axles', why: 'الحد المسموح' }
              : (cap > 0 ? { tons: cap, label: (_tLabel || 'العربية'), basis: 'truck', why: 'الحمل المسموح' } : null));
    if (_ref && tons > _ref.tons) { const _need = Math.max(1, Math.ceil(tons / _ref.tons));
      out.over_capacity = { tons: r2(tons), cap: r2(_ref.tons), trucks, need: _need, label: _ref.label, basis: _ref.basis };
      out.warn = `الحمل المعلن ${r2(tons)} طن أعلى من ${_ref.why} لـ${_ref.label} (${r2(_ref.tons)} طن) — محتاج ${_need} عربيات، أو العربية هتتحمّل فوق المسموح.`; } }
  if (limitUnknown) {
    out.limit_unknown = true;
    out.limit_unknown_reason = `حد الحمولة لـ${axleRow.label} مش متقرر في الإعدادات (max_tons = 0) — السعر اتحسب من غير فحص وزن.`;
  }
  if (sp > 0) { out.low = rnd(total * (1 - sp)); out.high = rnd(total * (1 + sp)); }
  if (_fuelMeasured) out.fuel_measured = _fuelMeasured;
  // ---- التكلفة والهامش (بالجنيه والنسبة) ----
  const truckLabel = ((((cfg.factors || []).find(f => f.id === 'truck') || {}).options) || [])[picked.truck] ? (cfg.factors.find(f => f.id === 'truck').options[picked.truck].label) : '';
  const cost = costOf(cfg, { km, tons, truck: truckLabel });
  const mg = (cfg.margin || {}); const minPct = +mg.min_pct || 0;
  out.truck = truckLabel; out.axles = axleN; out.axle_label = axleRow ? axleRow.label : ''; out.max_tons = maxTons || 0;
  out.cost = cost;
  if (cost.on) { const egp = r2(total - cost.total); const pct = total > 0 ? +(egp / total).toFixed(4) : 0;
    out.margin = { egp, pct, min_pct: minPct, flag: pct < minPct ? 'red' : 'ok' }; }
  else out.margin = { egp: null, pct: null, min_pct: minPct, flag: 'unknown' };
  // ---- العملة: الشحن الدولي بعملة كل دولة (سعر الصرف من الإعدادات أو من الطلب) ----
  const cur = String(input.currency || '').trim().toUpperCase().slice(0, 4);
  if (cur && cur !== 'EGP') {
    //     موجة ١: سعر الصرف من الإعدادات فقط — لا من الطلب
    const rate = +((cfg.fx || {})[cur] || 0);
    if (!(rate > 0)) throw bad(`لا سعر صرف للعملة ${cur} في الإعدادات. أضفه من شاشة التسعير أولًا.`);
    out.currency = cur; out.fx_rate = rate; out.price_fx = r2(total / rate); out.per_ton_fx = r2(total / rate / _chgTons); if (out.margin && out.margin.egp != null) out.margin.egp_fx = r2(out.margin.egp / rate);
  } else { out.currency = 'EGP'; out.fx_rate = 1; out.price_fx = total; out.per_ton_fx = r2(total / _chgTons); }
  // ---- العطلة (demurrage): من وقت التحميل والتفريغ الفعليين لو موجودين ----
  try {
    const dmIn = { from: from || input.from, to: to || input.to, country: input.country || input.to_country, place: input.place, truck: truckLabel,
      load_at: input.load_at || input.loaded_at, unload_at: input.unload_at || input.unloaded_at, rule_id: input.demurrage_rule };
    out.demurrage_terms = demurrageTerms(cfg, dmIn);
    const dm = demurrageOf(cfg, dmIn); if (dm && dm.on) out.demurrage = dm;
  } catch (e) { out.demurrage_terms = ''; }
  try { const _fl = costFloor(cfg, { km, tons, truck: truckLabel }); if (_fl) out.floor = _fl; } catch (e) {}
  if (_mktByTruck !== 1 && out.price > 0) {
    const _before = out.price, _after = r2(out.price * _mktByTruck);
    out.price = _after; out.exact_price = r2((out.exact_price || _before) * _mktByTruck);
    out.per_ton = _chgTons > 0 ? r2(_after / _chgTons) : out.per_ton; out.per_ton_fx = out.fx_rate ? r2(out.per_ton * out.fx_rate) : out.per_ton_fx;
    out.price_fx = out.fx_rate ? r2(_after * out.fx_rate) : out.price_fx;
    out.market_factor = _mktByTruck;
    lines.push({ label: 'ضغط السوق — ' + String(_tLabel || 'النوع'), detail: '×' + _mktByTruck, amount: r2(_after - _before) });
  }
  // ROAD-COST (٢ يناير ٢٠٢٧): مصروف الطريق. **مقفول على amount > 0** — لحد ما الإدارة تحط مبلغ،
  //   مفيش أي أثر على أي رقم (الحقل موجود والمسار مش ميت: بيتنفذ أول ما يبقى فيه مبلغ).
  //   mode='on_client' ⇒ المبلغ بيتضاف على اللي العميل بيدفعه · 'included' ⇒ جوّه السعر (سطر عرض بس).
  try {
    const _rc = (cfg && cfg.road_cost) || out.road_cost || {};
    if (_rc.on === true && +(_rc.amount) > 0) {
      if (_rc.mode === 'on_client') {
        const _b = +out.price || 0; out.price = roundMoney(_b + +_rc.amount);
        if (out.exact_price != null) out.exact_price = r2(+out.exact_price + +_rc.amount);
        lines.push({ label: 'مصروف الطريق (على العميل)', detail: _rc.currency || 'EGP', amount: +_rc.amount });
        out.road_cost_applied = 'on_client';
      } else {
        lines.push({ label: 'مصروف الطريق (شامل السعر)', detail: _rc.currency || 'EGP', amount: +_rc.amount });
        out.road_cost_applied = 'included';
      }
    } else { out.road_cost_applied = null; }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'pricing.js:road_cost' }); out.road_cost_applied = null; }
  out.slabs = slabs; out.lines = lines; if (_rough) out.rough = _rough;
  if (_needTruckType) { out.need_truck_type = true; out.warning = 'نوع العربية مش محدد — السعر محسوب على الحمولة الافتراضية (' + cap + ' طن). حدد النوع لدقة أعلى.'; }
  return out;
}

// ما يراه الزائر قبل الدخول
function publicOptions(cfg) {
  if (!cfg.enabled || !cfg.public_on) return { enabled: false };
  return { enabled: true, places: placeNames(cfg), asks: (cfg.factors || []).filter(f => f.ask && f.options.length > 1).map(f => ({ id: f.id, name: f.name, options: f.options.map(o => o.label), off: f.options.map(o => !!o.off), modes: f.options.map(o => o.mode === 'm3' ? { mode: 'm3', cap: o.cap, density: o.density } : o.mode === 'ask' ? { mode: 'ask' } : null) })), base_tons: cfg.base_tons, min_km: cfg.min_km, note: cfg.note || '',
    axles: (cfg.axles && cfg.axles.on ? (cfg.axles.options || []).filter(o => +o.max_tons > 0).map(o => +o.n) : []),
    tariff: null };
}
function publicQuote(cfg, q) {
  if (q.on_request) return q;
  // UI-021 (٢٩ ديسمبر ٢٠٢٦): الحاسبة العامة بتعرض **نطاق** (من/إلى) مش رقم واحد.
  // النطاق = السعر المحسوب ± نسبة معلنة (public_range_pct من الإعدادات، افتراضي ٨٪) — السعر الداخلي ما بيتغيرش.
  try {
    const pct = (() => { const v = Number(cfg && cfg.public_range_pct); return Number.isFinite(v) && v > 0 && v < 50 ? v : 8; })();
    const price = Number(q.price);
    if (Number.isFinite(price) && price > 0 && q.low === undefined) {
      q = Object.assign({}, q, { low: roundMoney(price * (1 - pct / 100)), high: roundMoney(price * (1 + pct / 100)), range_pct: pct });
    }
  } catch (e) { /* النطاق مايوقفش التسعير */ }
  const o = { from: q.from, to: q.to, km: q.km, km_charged: q.km_charged, km_exact: q.km_exact, km_auto: q.km_auto, tons: q.tons, tons_charged: q.tons_charged, trucks: q.trucks || 1, truck_capacity: q.truck_capacity || null, price: q.price, per_ton: q.per_ton, note: q.note }; if (q.low !== undefined) { o.low = q.low; o.high = q.high; o.price_min = q.low; o.price_max = q.high; if (q.range_pct) o.range_pct = q.range_pct; } if (q.demurrage_terms) o.demurrage_terms = q.demurrage_terms; if (q.limit_unknown) { o.limit_unknown = true; o.limit_unknown_reason = q.limit_unknown_reason; } if (q.demurrage && q.demurrage.on && q.demurrage.amount != null) o.demurrage = { label: q.demurrage.label, hours: q.demurrage.hours, free_hours: q.demurrage.free_hours, amount: q.demurrage.amount, currency: q.demurrage.currency, provisional: !!q.demurrage.provisional }; return o; }   // 2026-12-05 (قرار محمد 64443656/64524741): العامة تشوف سعر واحد بس، من غير شرائح ولا تفاصيل


// 2026-12-10: نفس المصدر (places-extra.js) — مدن جديدة + أسماء بديلة، من غير أي إعادة تسمية للأصل
try { const PX = require('./places-extra');
  for (const p of PX.PLACES_EXTRA) { if (!(p.lat > 0 && p.lng > 0)) continue; if (!PLACES.some(x => x[0] === p.ar)) PLACES.push([p.ar, +p.lat, +p.lng]); }
  for (const canon in PX.ALIASES_EXTRA) { const list = ALIASES[canon] || (ALIASES[canon] = []); for (const a of PX.ALIASES_EXTRA[canon]) if (!list.includes(a)) list.push(a); }
} catch (e) { /* مايوقفش التحميل */ }


// بند ١٧٥ (١٨ ديسمبر): مصدر واحد لرقمي المسافة. قبل كده الرقمين (١٧٠٠ كم أطول مسار / ٥٠٠٠ كم أقصى مدى تشغيلي)
// كانوا مكتوبين في أكتر من مكان واتشالوا من الصفحة من غير معامل يمنع رجوعهم بأرقام مختلفة.
// دلوقتي: التعريف هنا بس، والقيمة قابلة للتغيير من الإعدادات (max_route_km / max_operational_km) — أي مكان تاني يقرأ من هنا.
const ROUTE_LIMITS = { max_route_km: 1700, max_operational_km: 5000 };
function limits() {
  const s = (() => { try { return require('./db').getSettings() || {}; } catch (e) { return {}; } })();
  const pick = (k) => { const v = Number(s[k]); return v > 0 ? v : ROUTE_LIMITS[k]; };
  return { max_route_km: pick('max_route_km'), max_operational_km: pick('max_operational_km'), source: 'pricing.limits' };
}
function routeAllowed(km) { const n = Number(km); if (!(n > 0)) return { ok: false, why: 'no_distance' }; const L = limits(); if (n > L.max_operational_km) return { ok: false, why: 'over_operational', limit: L.max_operational_km }; if (n > L.max_route_km) return { ok: false, why: 'over_route', limit: L.max_route_km }; return { ok: true }; }

// خصم الحجم التراكمي لكبار العملاء (WP-34). اتنقل هنا من كوميت 1df303eb،
// وضاع في دمج 7510e25f (wp-34-key-accounts → integ/20261222) لما pricing.js اتحل بالجهة التانية.
// keyaccounts.js:410 بينادي kaDiscount، فغيابها كان بيرمي TypeError على /api/key-accounts/price-preview.
// سلوكها الافتراضي بدون شرائح مسجلة: خصم ٠٪ ونص واضح — مفيش قرار تسعير بيتاخد هنا.
function kaVolumeTiers(list) {
  const arr = Array.isArray(list) ? list : [];
  return arr.map((t) => ({ from_egp: Math.max(0, +((t && t.from_egp) || 0)), pct: Math.max(0, Math.min(100, +((t && t.pct) || 0))) }))
    .sort((a, b) => a.from_egp - b.from_egp);
}
function kaDiscount(volumeEgp, tiers) {
  const list = kaVolumeTiers(tiers);
  const v = Math.max(0, +volumeEgp || 0);
  if (!list.length) return { pct: 0, tier: null, tiers: [], note: 'شرائح الحجم مؤجلة بقرار محمد ٢٦ ديسمبر (268427289) — صفر لحد التشغيل، وتتفعّل بعد أول شهر شغل حقيقي بأرقام من التشغيل' };
  let hit = null; for (const t of list) if (v >= t.from_egp) hit = t;
  return { pct: hit ? hit.pct : 0, tier: hit, tiers: list, note: hit ? `حجم ${v.toLocaleString('en-US')} ج.م → شريحة من ${hit.from_egp.toLocaleString('en-US')} بخصم ${hit.pct}%` : 'الحجم أقل من أول شريحة — مفيش خصم' };
}
module.exports = { get, defaults, clean, quote, distance, resolve, placeNames, publicOptions, publicQuote, kmBasis, KM_FLOOR, capacityOf, costFloor, demurrageOf, demurrageTerms, demurrageDefaultsText, dtRuleFor, PLACES, ROUND_STEPS, roundMoney, limits, routeAllowed, ROUTE_LIMITS, kaVolumeTiers, kaDiscount };

require('./pricinglimits').install(module.exports);

