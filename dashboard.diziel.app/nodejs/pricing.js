'use strict';
// حاسبة التسعير الاسترشادي بالشرائح (زي شرائح الكهرباء): كل جزء من المسافة بيتحاسب بسعر شريحته.
//   سعر الطن          = مجموع (كيلومترات كل شريحة × سعر الشريحة للطن/كم)
//   السعر الأساسي     = سعر الطن × الوزن الأساسي (الوزن الأقل منه يتحاسب كالأساسي)
//   معامل الوزن       = 1 + مجموع (الأطنان فوق الأساسي في كل شريحة وزن × نسبة الشريحة)
//   معامل السولار     = 1 + نسبة السولار من التكلفة × (السعر الحالي ÷ السعر المرجعي − 1)
//   السعر الاسترشادي  = السعر الأساسي × معامل الوزن × معامل السولار × باقي المعاملات + الإضافات الثابتة
// كل الأرقام تتعدّل من صفحة (التسعير) داخل النظام، والحاسبة العامة على الموقع تستخدم نفس الدالة.
const D = require('./db');

const PLACES = [['القاهرة', 30.04, 31.24], ['الجيزة', 30.01, 31.21], ['الإسكندرية', 31.2, 29.92], ['بورسعيد', 31.26, 32.3], ['السويس', 29.97, 32.55], ['الإسماعيلية', 30.6, 32.27], ['دمياط', 31.42, 31.81], ['المنصورة', 31.04, 31.38],
  ['طنطا', 30.79, 31.0], ['الزقازيق', 30.59, 31.5], ['بنها', 30.46, 31.18], ['شبين الكوم', 30.55, 31.01], ['دمنهور', 31.04, 30.47], ['كفر الشيخ', 31.11, 30.94], ['الفيوم', 29.31, 30.84], ['بني سويف', 29.07, 31.1], ['المنيا', 28.1, 30.75],
  ['أسيوط', 27.18, 31.18], ['سوهاج', 26.56, 31.69], ['قنا', 26.16, 32.72], ['الأقصر', 25.69, 32.64], ['أسوان', 24.09, 32.9], ['الغردقة', 27.26, 33.81], ['سفاجا', 26.73, 33.94], ['مرسى مطروح', 31.35, 27.24], ['الخارجة', 25.44, 30.55],
  ['العريش', 31.13, 33.8], ['العين السخنة', 29.6, 32.32], ['العاشر من رمضان', 30.3, 31.74], ['السادس من أكتوبر', 29.94, 30.92], ['مدينة السادات', 30.36, 30.53], ['برج العرب', 30.85, 29.6], ['العاصمة الإدارية', 30.02, 31.76],
  ['العبور', 30.23, 31.48], ['بدر', 30.14, 31.72], ['العلمين', 30.83, 28.95], ['كوم أمبو', 24.47, 32.95], ['إدفو', 24.98, 32.87], ['نجع حمادي', 26.05, 32.24], ['توشكى', 22.78, 31.48], ['شرق العوينات', 22.58, 28.72], ['أبو سمبل', 22.34, 31.63],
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
// أسماء تانية بيكتبها الناس للمكان نفسه (المحافظة، الاختصار، الرقم بدل الكلمة)
const ALIASES = { 'السادس من أكتوبر': ['6 أكتوبر', 'أكتوبر', 'مدينة 6 أكتوبر', 'السادس'], 'العاشر من رمضان': ['10 رمضان', 'العاشر'], 'الإسكندرية': ['اسكندرية', 'إسكندرية'], 'مرسى مطروح': ['مطروح'],
  'العين السخنة': ['السخنة', 'عين السخنة'], 'العاصمة الإدارية': ['العاصمة', 'العاصمة الإدارية الجديدة'], 'الزقازيق': ['الشرقية'], 'المنصورة': ['الدقهلية'], 'طنطا': ['الغربية'], 'شبين الكوم': ['المنوفية'], 'دمنهور': ['البحيرة'],
  'بنها': ['القليوبية'], 'الخارجة': ['الوادي الجديد'], 'الغردقة': ['البحر الأحمر'], 'العريش': ['شمال سيناء'], 'الطور': ['جنوب سيناء', 'طور سيناء'], 'كفر الشيخ': ['كفرالشيخ'], 'مدينة السادات': ['السادات'],
  'القاهرة الجديدة': ['التجمع', 'التجمع الخامس'], 'المحلة الكبرى': ['المحلة'], 'شبرا الخيمة': ['شبرا'], 'الصالحية الجديدة': ['الصالحية'], 'العبور': ['مدينة العبور'], 'بدر': ['مدينة بدر'], 'الجيزة': ['جيزة'], 'القنطرة': ['القنطرة غرب', 'القنطرة شرق'], 'الواحات البحرية': ['الباويطي'], 'بلطيم': ['البرلس'], 'النوبارية': ['النوبارية الجديدة'], 'الدخيلة': ['ميناء الدخيلة'], 'أبو قير': ['ميناء أبو قير'], 'المطرية دقهلية': ['المطرية الدقهلية'], 'مدينة بدر البحيرة': ['بدر البحيرة'], 'سانت كاترين': ['سانت كاترين'], 'الكيلو 21': ['الكيلو ٢١'], 'القناطر الخيرية': ['القناطر'], 'ميناء دمياط': ['ميناء دمياط'], 'أبو رواش': ['ابو رواش الصناعية'], 'القاهرة': ['مصر', 'قاهرة'] };
const ROUND_STEPS = [0, 1, 5, 10, 25, 50, 100];

function defaults() {
  const types = (D.getSettings().lists.truck_types || []).slice(0, 30);
  return {
    enabled: true, public_on: true, show_tariff: true, base_tons: 30, min_km: 50,
    tiers: [{ upto: 50, rate: 3.5 }, { upto: 100, rate: 3 }, { upto: 200, rate: 2 }, { upto: 300, rate: 1.5 }, { upto: 450, rate: 1 }, { upto: 750, rate: 0.5 }, { upto: 1100, rate: 0.5 }, { upto: 1700, rate: 0.5 }],
    weight_tiers: [{ upto: null, pct: 0.0075 }],
    fuel: { on: false, base: 0, current: 0, share: 0.35 },
    factors: [
      { id: 'truck', name: 'نوع السيارة', ask: true, options: (types.length ? types : ['تريلا']).map(t => ({ label: t, mult: 1, add: 0 })) },
      { id: 'road', name: 'حالة الطريق', ask: false, options: [{ label: 'طريق عادي', mult: 1, add: 0 }] },
      { id: 'market', name: 'حالة السوق', ask: false, options: [{ label: 'عادي', mult: 1, add: 0 }] },
      { id: 'kind', name: 'نوع النقل', ask: false, options: [{ label: 'نقل عادي', mult: 1, add: 0 }] },
      { id: 'insurance', name: 'التأمين', ask: false, options: [{ label: 'بدون تأمين', mult: 1, add: 0 }] }],
    min_price: 0, round_to: 50, spread: 0, road_factor: 1.25, routes: [], places: [],
    note: 'السعر استرشادي وغير ملزم. السعر النهائي بعد مراجعة فريق ديزل لتفاصيل الشحنة.',
  };
}
const get = () => { const s = D.getSettings().pricing; return s && typeof s === 'object' && Array.isArray(s.tiers) ? s : defaults(); };

// ---------- تنقية وحفظ الإعدادات ----------
function clean(b, bad) {
  const num = (v, l, min, max) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? +v : NaN); if (!Number.isFinite(n) || n < min || n > max) throw bad(`${l}: اكتب رقم بين ${min} و ${max}`); return n; };
  const txt = (v, l, max) => { const s = String(v ?? '').trim(); if (!s) throw bad(`${l}: مطلوب`); if (s.length > max) throw bad(`${l}: أطول من ${max} حرف`); return s; };
  if (!b || typeof b !== 'object') throw bad('بيانات التسعير غير صحيحة');
  const out = { enabled: !!b.enabled, public_on: !!b.public_on, show_tariff: !!b.show_tariff };
  out.base_tons = num(b.base_tons, 'الوزن الأساسي', 1, 200); out.min_km = num(b.min_km, 'أقل مسافة محاسبة', 0, 500);
  if (!Array.isArray(b.tiers) || !b.tiers.length || b.tiers.length > 20) throw bad('شرائح المسافة: من شريحة واحدة إلى 20 شريحة');
  let prev = 0; out.tiers = b.tiers.map((t, i) => { const last = i === b.tiers.length - 1; const open = last && (t.upto === null || t.upto === '' || t.upto === undefined);
    const upto = open ? null : num(t.upto, `شريحة المسافة ${i + 1} (حتى كم)`, 1, 10000); if (upto !== null && upto <= prev) throw bad(`شريحة المسافة ${i + 1}: نهايتها لازم تكون أكبر من نهاية الشريحة اللي قبلها (${prev} كم)`); if (upto !== null) prev = upto;
    return { upto, rate: num(t.rate, `شريحة المسافة ${i + 1} (السعر)`, 0, 1000) }; });
  const wt = Array.isArray(b.weight_tiers) ? b.weight_tiers : []; if (wt.length > 10) throw bad('شرائح الوزن: 10 شرائح بحد أقصى');
  prev = out.base_tons; out.weight_tiers = wt.map((t, i) => { const last = i === wt.length - 1; const open = last && (t.upto === null || t.upto === '' || t.upto === undefined);
    const upto = open ? null : num(t.upto, `شريحة الوزن ${i + 1} (حتى طن)`, 1, 1000); if (upto !== null && upto <= prev) throw bad(`شريحة الوزن ${i + 1}: نهايتها لازم تكون أكبر من ${prev} طن`); if (upto !== null) prev = upto;
    return { upto, pct: num(t.pct, `شريحة الوزن ${i + 1} (الزيادة لكل طن)`, 0, 0.2) }; });
  const f = b.fuel || {}; out.fuel = { on: !!f.on, base: num(f.base ?? 0, 'سعر السولار المرجعي', 0, 1000), current: num(f.current ?? 0, 'سعر السولار الحالي', 0, 1000), share: num(f.share ?? 0, 'نسبة السولار من التكلفة', 0, 1) };
  if (out.fuel.on && !(out.fuel.base > 0 && out.fuel.current > 0)) throw bad('تعديل السولار: اكتب السعر المرجعي والسعر الحالي (أكبر من صفر) أو أوقف التعديل');
  const fs = Array.isArray(b.factors) ? b.factors : []; if (fs.length > 12) throw bad('العوامل: 12 عامل بحد أقصى'); const ids = new Set();
  out.factors = fs.map((x, i) => { const name = txt(x.name, `اسم العامل ${i + 1}`, 40); let id = /^[a-z0-9_]{1,24}$/.test(String(x.id || '')) ? String(x.id) : 'f' + Math.random().toString(36).slice(2, 9); while (ids.has(id)) id += 'x'; ids.add(id);
    const ops = Array.isArray(x.options) ? x.options : []; if (!ops.length || ops.length > 30) throw bad(`العامل (${name}): من اختيار واحد إلى 30 اختيار`);
    return { id, name, ask: !!x.ask, options: ops.map((o, j) => { const label = txt(o.label, `العامل (${name}) الاختيار ${j + 1}`, 40); const r = { label, mult: num(o.mult ?? 1, `العامل (${name}): المعامل`, 0.1, 10), add: num(o.add ?? 0, `العامل (${name}): الإضافة`, -1e6, 1e6) };
      if (o.mode === 'm3') Object.assign(r, { mode: 'm3', first: num(o.first ?? 15, `${label}: سعر المتر للكيلو الأول`, 0, 1e5), per_km: num(o.per_km ?? 4, `${label}: سعر المتر لكل كيلو بعده`, 0, 1e4), density: num(o.density ?? 1.4, `${label}: الطن في المتر`, 0.1, 5), cap: num(o.cap ?? 20, `${label}: سعة العربية (متر)`, 1, 500) });
      else if (o.mode === 'ask') r.mode = 'ask'; return r; }) }; });
  out.min_price = num(b.min_price ?? 0, 'أقل سعر', 0, 1e7); out.round_to = num(b.round_to ?? 0, 'التقريب', 0, 100); if (!ROUND_STEPS.includes(out.round_to)) throw bad('التقريب: اختر من القائمة');
  out.spread = num(b.spread ?? 0, 'هامش النطاق', 0, 0.5); out.road_factor = num(b.road_factor ?? 1.25, 'معامل الطريق', 1, 2);
  const rs = Array.isArray(b.routes) ? b.routes : []; if (rs.length > 500) throw bad('المسافات المسجلة: 500 مسار بحد أقصى');
  out.routes = rs.map((r, i) => ({ from: txt(r.from, `المسار ${i + 1} (من)`, 40), to: txt(r.to, `المسار ${i + 1} (إلى)`, 40), km: num(r.km, `المسار ${i + 1} (كم)`, 1, 5000) }));
  const ps = Array.isArray(b.places) ? b.places : []; if (ps.length > 300) throw bad('الأماكن الإضافية: 300 مكان بحد أقصى');
  out.places = ps.map((p, i) => { const name = txt(p.name, `المكان الإضافي ${i + 1} (الاسم)`, 40); return { name, lat: num(p.lat, `المكان (${name}): خط العرض`, 15, 35), lng: num(p.lng, `المكان (${name}): خط الطول`, 20, 40),
    aliases: (Array.isArray(p.aliases) ? p.aliases : String(p.aliases || '').split(/[،,]/)).map(x => String(x).trim()).filter(Boolean).slice(0, 10).map(x => x.slice(0, 40)) }; });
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
// كل الأماكن المعروفة: اللي الإدارة ضافتها بإحداثياتها + الثابتة + أسماء المسارات المسجلة (من غير إحداثيات)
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
  const all = allPlaces(cfg); const a = norm(text), l = loose(text); if (!a || !l) return { place: null, suggest: [] };
  const hit = all.find(p => p.keys.some(k => norm(k) === a)) || all.find(p => p.keys.some(k => loose(k) === l)); if (hit) return { place: hit };
  if (l.length >= 3) { const start = all.filter(p => p.keys.some(k => loose(k).startsWith(l))); if (start.length === 1) return { place: start[0] };
    const part = start.length ? start : all.filter(p => p.keys.some(k => loose(k).includes(l))); if (part.length === 1) return { place: part[0] }; if (part.length > 1) return { place: null, suggest: part.slice(0, 5).map(p => p.name) }; }
  const scored = all.map(p => ({ p, d: Math.min(...p.keys.map(k => { const lk = loose(k); return Math.min(lev(lk, l), ...lk.split(' ').filter(w => w.length >= 3).map(w => lev(w, l) + 1)); })) })).sort((x, y) => x.d - y.d);
  const max = l.length <= 4 ? 1 : 2; if (scored[0] && scored[0].d <= max && !(scored[1] && scored[1].d === scored[0].d)) return { place: scored[0].p };
  return { place: null, suggest: scored.filter(x => x.d <= max + 1).slice(0, 5).map(x => x.p.name) };
}
function distance(cfg, from, to) {
  const ra = resolve(cfg, from), rb = resolve(cfg, to); if (!ra.place || !rb.place) return null; const pa = ra.place, pb = rb.place;
  const res = (km, exact) => ({ km, exact, from: pa.name, to: pb.name }); if (pa.name === pb.name) return res(0, true);
  const a = norm(pa.name), b = norm(pb.name);
  const r = (cfg.routes || []).find(x => (norm(x.from) === a && norm(x.to) === b) || (norm(x.from) === b && norm(x.to) === a)); if (r) return res(r.km, true);
  if (pa.lat == null || pb.lat == null) return null;
  const rad = Math.PI / 180, dLat = (pb.lat - pa.lat) * rad, dLng = (pb.lng - pa.lng) * rad; const x = Math.sin(dLat / 2) ** 2 + Math.cos(pa.lat * rad) * Math.cos(pb.lat * rad) * Math.sin(dLng / 2) ** 2;
  const air = 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)); return res(Math.max(5, Math.round(air * (cfg.road_factor || 1.25) / 5) * 5), false);
}
// رسالة واضحة لما المكان مش معروف، مع اقتراحات قريبة
function placeError(cfg, from, to) {
  for (const t of [from, to]) { const r = resolve(cfg, t); if (!r.place) return `مش لاقيين "${String(t).trim()}" في قائمة الأماكن.` + (r.suggest && r.suggest.length ? ` تقصد: ${r.suggest.join('، ')}؟` : ' اختار أقرب مدينة من القائمة، أو اكتب المسافة بالكيلومتر.'); }
  return 'المسافة بين المكانين دول مش متسجلة. اكتب المسافة بالكيلومتر.';
}

// ---------- الحساب ----------
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
function quote(cfg, input, bad) {
  const posNum = (v, l, max) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? +v : NaN); if (!Number.isFinite(n) || n <= 0 || n > max) throw bad(`${l}: اكتب رقم أكبر من صفر`); return n; };
  const tons = posNum(input.tons, 'الوزن بالطن', 1000);
  let kmIn, exact = true, auto = false, from, to;
  if (input.km !== undefined && input.km !== null && input.km !== '') kmIn = posNum(input.km, 'المسافة بالكيلومتر', 10000);
  else { const d = distance(cfg, input.from, input.to); if (!d) throw bad(String(input.from || '').trim() && String(input.to || '').trim() ? placeError(cfg, input.from, input.to) : 'اكتب المسافة بالكيلومتر، أو اختر مكان التحميل ومكان التسليم من القائمة'); if (!(d.km > 0)) throw bad('مكان التحميل ومكان التسليم لازم يكونوا مختلفين'); kmIn = d.km; exact = d.exact; auto = true; from = d.from; to = d.to; }
  const km = Math.max(kmIn, cfg.min_km || 0); const lines = [];
  // الاختيارات (نوع الشاحنة...): بعضها ليه طريقة حساب خاصة (القلاب بالمتر المكعب) أو سعره بعد المعاينة
  const choices = input.choices && typeof input.choices === 'object' ? input.choices : {}; const picked = {}; let special = null;
  for (const f of cfg.factors || []) { let ix = 0; if (f.ask && choices[f.id] !== undefined) { ix = Math.trunc(+choices[f.id]); if (!(ix >= 0 && ix < f.options.length)) throw bad(`${f.name}: اختيار غير صحيح`); } picked[f.id] = ix; const o = f.options[ix]; if (o.mode && !special) special = o; }
  if (special && special.mode === 'ask') return { from, to, km: kmIn, km_charged: km, km_exact: exact, km_auto: auto, tons, on_request: true, label: special.label, picked, note: 'السعر بيتحدد بعد معاينة الحمولة والطريق. ابعتلنا التفاصيل على واتساب وهنرد عليك بسرعة.' };
  let prev = 0, perTon = 0, price, base; const slabs = [];
  if (special && special.mode === 'm3') { const m3 = r2(tons / special.density); if (m3 > special.cap) throw bad(`الحمولة (${m3} متر مكعب تقريباً) أكبر من سعة ${special.label} (${special.cap} متر = حوالي ${r2(special.cap * special.density)} طن). اختار عربية أكبر أو قسّمها على أكتر من نقلة.`);
    const perM3 = r2(special.first + special.per_km * Math.max(0, km - 1)); base = r2(perM3 * m3); price = base;
    lines.push({ label: 'سعر المتر المكعب', detail: `${special.first} أول كيلو + ${special.per_km} × ${r2(Math.max(0, km - 1))} كم`, value: perM3 }); lines.push({ label: `عدد الأمتار (${tons} طن ÷ ${special.density})`, detail: `${perM3} × ${m3} متر`, value: base });
  } else {
  // شرائح المسافة التصاعدية
  cfg.tiers.forEach((t, i) => { const last = i === cfg.tiers.length - 1; const end = t.upto === null || (last && km > t.upto) ? Infinity : t.upto; const seg = Math.max(0, Math.min(km, end) - prev);
    if (seg > 0) { const amt = seg * t.rate; perTon += amt; slabs.push({ from: prev, to: Math.min(km, end), km: seg, rate: t.rate, amount: r2(amt) }); } prev = t.upto === null ? prev : Math.max(prev, t.upto); });
  perTon = r2(perTon); base = r2(perTon * cfg.base_tons);
  // معامل الوزن
  let wf = 1; const extra = Math.max(0, tons - cfg.base_tons);
  if (extra > 0) { let p = cfg.base_tons; cfg.weight_tiers.forEach((t, i) => { const last = i === cfg.weight_tiers.length - 1; const end = t.upto === null || (last && tons > t.upto) ? Infinity : t.upto; const seg = Math.max(0, Math.min(tons, end) - p); if (seg > 0) wf += seg * t.pct; p = t.upto === null ? p : Math.max(p, t.upto); }); }
  price = base * wf;
  lines.push({ label: 'سعر الطن من شرائح المسافة', detail: `${km} كم`, value: perTon }); lines.push({ label: `السعر عند الوزن الأساسي (${cfg.base_tons} طن)`, detail: `${perTon} × ${cfg.base_tons}`, value: base });
  if (wf !== 1) lines.push({ label: `زيادة الوزن (${r2(extra)} طن فوق الأساسي)`, detail: `× ${+wf.toFixed(4)}`, value: r2(price) });
  }
  // السولار
  const fu = cfg.fuel || {}; if (fu.on && fu.base > 0 && fu.current > 0) { const ff = 1 + fu.share * (fu.current / fu.base - 1); price *= ff; lines.push({ label: 'تعديل السولار', detail: `× ${+ff.toFixed(4)} (السولار ${fu.current} بدل ${fu.base})`, value: r2(price) }); }
  // باقي العوامل
  let adds = 0;
  for (const f of cfg.factors || []) { const o = f.options[picked[f.id]]; if (o === special) continue; if (o.mult !== 1) { price *= o.mult; lines.push({ label: `${f.name}: ${o.label}`, detail: `× ${o.mult}`, value: r2(price) }); } if (o.add) { adds += o.add; lines.push({ label: `${f.name}: ${o.label}`, detail: `${o.add > 0 ? '+' : '−'} ${Math.abs(o.add)} جنيه`, value: r2(price + adds) }); } }
  price += adds; if (cfg.min_price > 0 && price < cfg.min_price) { price = cfg.min_price; lines.push({ label: 'أقل سعر للرحلة', detail: '', value: r2(price) }); }
  const step = cfg.round_to || 0; const rnd = (v) => step > 0 ? Math.round(v / step) * step : r2(v); const total = rnd(Math.max(0, price));
  const sp = cfg.spread || 0; const out = { from, to, km: kmIn, km_charged: km, km_exact: exact, km_auto: auto, tons, tons_charged: special ? tons : Math.max(tons, cfg.base_tons), price: total, per_ton: r2(total / tons), exact_price: r2(price), picked, note: cfg.note || '' };
  if (sp > 0) { out.low = rnd(total * (1 - sp)); out.high = rnd(total * (1 + sp)); }
  out.slabs = slabs; out.lines = lines; return out;
}

// ما يراه الزائر قبل الدخول
function publicOptions(cfg) {
  if (!cfg.enabled || !cfg.public_on) return { enabled: false };
  return { enabled: true, places: placeNames(cfg), asks: (cfg.factors || []).filter(f => f.ask && f.options.length > 1).map(f => ({ id: f.id, name: f.name, options: f.options.map(o => o.label), modes: f.options.map(o => o.mode === 'm3' ? { mode: 'm3', cap: o.cap, density: o.density } : o.mode === 'ask' ? { mode: 'ask' } : null) })), base_tons: cfg.base_tons, min_km: cfg.min_km, note: cfg.note || '',
    tariff: cfg.show_tariff ? { tiers: cfg.tiers, weight_tiers: cfg.weight_tiers, base_tons: cfg.base_tons, fuel_on: !!(cfg.fuel && cfg.fuel.on) } : null };
}
function publicQuote(cfg, q) { if (q.on_request) return q; const o = { from: q.from, to: q.to, km: q.km, km_charged: q.km_charged, km_exact: q.km_exact, km_auto: q.km_auto, tons: q.tons, tons_charged: q.tons_charged, price: q.price, per_ton: q.per_ton, note: q.note }; if (q.low !== undefined) { o.low = q.low; o.high = q.high; } if (cfg.show_tariff) { o.slabs = q.slabs; o.lines = q.lines; } return o; }

module.exports = { get, defaults, clean, quote, distance, resolve, placeNames, publicOptions, publicQuote, PLACES, ROUND_STEPS };
