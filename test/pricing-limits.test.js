'use strict';
// ============================================================================
// بند: إعدادات التسعير المرن — أقل مسافة محاسبة · سقف السعر · أقل سعر للنقلة
//   node test/pricing-limits.test.js
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (رسالتين 282022345 و 282034512): «السقف هنا لمسافة 1100»
// بيثبت:
//   ١) ٩٩ كم أقل من الحد الأدنى ⇒ مرفوضة · ١٠٠ كم ⇒ عدّت
//   ٢) السقف مربوط بالمسافة: ١٬١٠٠ كم ⇒ ٥٥٬٠٠٠ · ١٬٤٠٠ كم ⇒ ٥٥٬٠٠٠ · ٩٠٠ كم ⇒ من غير سقف
//      ولو السعر المحسوب أقل من السقف عند ١٬١٠٠ ⇒ بيفضل المحسوب (السقف حد أقصى مش حد أدنى)
//   ٣) سعر ٧٬٠٠٠ ⇒ بيترفع لـ٨٬٠٠٠
//   ٤) القيم بتتحفظ وبتتقرا من الإعدادات، وبره المدى بترفض
//   ٥) باقي المحرك زي ما هو: خمس حالات أسعارها جو المدى بتطلع بنفس الأرقام
//   ٦) التركيب على موديول التسعير الحقيقي (من غير قاعدة بيانات) بيمشي على نفس القواعد
// ============================================================================

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const bad = (m) => { throw new Error(m); };

const L = require('../pricinglimits');
const CFG = { min_km: 100, price_cap_amount: 55000, price_cap_from_km: 1100, min_trip_price: 8000 };

// دالة quote مزيّفة بترجع نفس شكل خرج المحرك — عشان نقيس اللفّة نفسها من غير قاعدة بيانات
const fakeBase = (price, extra) => (cfg, input) => Object.assign({
  km: +input.km, km_charged: +input.km, tons: +input.tons || 30, price, per_ton: price / (+input.tons || 30),
  fx_rate: 1, price_fx: price, per_ton_fx: price / (+input.tons || 30), lines: [], exact_price: price,
}, extra || {});

console.log('— ١) أقل مسافة محاسبة —');
{
  const a99 = L.applyLimits(CFG, fakeBase(12500)(CFG, { km: 99, tons: 30 }), bad);
  eq(a99.price, 12500, '٩٩ كم بتتحسب ١٠٠ وبالسعر ١٢٬٥٠٠');
  ok(a99.lines.some((x) => /الحد الأدنى 100 كيلو مسافة/.test(x.label)), 'سطر «الحد الأدنى ١٠٠ كيلو مسافة» ظاهر');
  eq(L.applyLimits(CFG, fakeBase(12500)(CFG, { km: 60, tons: 30 }), bad).price, 12500, '٦٠ كم بتتحسب ١٠٠ برضه');
  const a100 = L.applyLimits(CFG, fakeBase(12500)(CFG, { km: 100, tons: 30 }), bad);
  eq(a100.price, 12500, '١٠٠ كم بالسعر نفسه');
  ok(!a100.lines.some((x) => /الحد الأدنى/.test(x.label)), '١٠٠ كم: مفيش سطر حد أدنى');
  eq(L.applyLimits(CFG, fakeBase(15450)(CFG, { km: 150, tons: 30 }), bad).price, 15450, '١٥٠ كم عدّت بنفس السعر');
}

console.log('— ٢) السقف مربوط بالمسافة —');
{
  const cap1400 = L.applyLimits(CFG, fakeBase(61500)(CFG, { km: 1400, tons: 30 }), bad);
  eq(cap1400.price, 55000, '١٬٤٠٠ كم: ٦١٬٥٠٠ بيتقص لـ٥٥٬٠٠٠');
  eq(cap1400.per_ton, 1833.33, 'سعر الطن اتعاد حسابه بعد السقف');
  ok(cap1400.lines.some((x) => /سقف السعر/.test(x.label)), 'سطر السقف ظاهر في تفصيل السعر');
  const twoUnder = L.applyLimits(CFG, fakeBase(68500, { trucks: 2 })(CFG, { km: 1100, tons: 40 }), bad);
  eq(twoUnder.price, 68500, 'عربيتين عند ١٬١٠٠ كم: السقف ١١٠٬٠٠٠ فالسعر ٦٨٬٥٠٠ بيفضل');
  const twoOver = L.applyLimits(CFG, fakeBase(129500, { trucks: 2 })(CFG, { km: 1500, tons: 60 }), bad);
  eq(twoOver.price, 110000, 'عربيتين: ١٢٩٬٥٠٠ بيتقص لـ١١٠٬٠٠٠ (٥٥٬٠٠٠ لكل عربية)');
  const cap1100 = L.applyLimits(CFG, fakeBase(56000)(CFG, { km: 1100, tons: 30 }), bad);
  eq(cap1100.price, 55000, '١٬١٠٠ كم بالظبط: ٥٦٬٠٠٠ بيتقص لـ٥٥٬٠٠٠');
  const below = L.applyLimits(CFG, fakeBase(51500)(CFG, { km: 1100, tons: 30 }), bad);
  eq(below.price, 51500, '١٬١٠٠ كم والسعر المحسوب ٥١٬٥٠٠ ⇒ بيفضل ٥١٬٥٠٠ (السقف مش أرضية)');
  eq(below.lines.length, 0, 'مفيش سطر سقف اتضاف لما السعر تحت السقف');
  const noCap = L.applyLimits(CFG, fakeBase(45000)(CFG, { km: 900, tons: 30 }), bad);
  eq(noCap.price, 45000, '٩٠٠ كم: من غير سقف، السعر المحسوب زي ما هو');
  const capOff = L.applyLimits(Object.assign({}, CFG, { price_cap_amount: 0 }), fakeBase(61500)(CFG, { km: 1400, tons: 30 }), bad);
  eq(capOff.price, 61500, 'سقف = ٠ ⇒ السقف مقفول');
}

console.log('— ٣) أقل سعر للنقلة —');
{
  const floored = L.applyLimits(CFG, fakeBase(7000)(CFG, { km: 100, tons: 30 }), bad);
  eq(floored.price, 8000, '٧٬٠٠٠ بيترفع لـ٨٬٠٠٠');
  ok(floored.lines.some((x) => x.label === 'أقل سعر للنقلة'), 'سطر أقل سعر للنقلة ظاهر في تفصيل السعر');
  const inside = L.applyLimits(CFG, fakeBase(15450)(CFG, { km: 150, tons: 30 }), bad);
  eq(inside.price, 15450, 'سعر جو المدى ما اتغيّرش');
  eq(inside.lines.length, 0, 'مفيش سطور زيادة اتضافت لسعر جو المدى');
}

console.log('— ٤) الإعدادات: حفظ وقراءة ومدى —');
{
  const saved = L.applyClean({}, { min_km: 100, price_cap_amount: 55000, price_cap_from_km: 1100, min_trip_price: 8000 }, bad, {});
  eq(saved.min_km, 100, 'أقل مسافة اتحفظت ١٠٠');
  eq(saved.price_cap_amount, 55000, 'السقف اتحفظ ٥٥٬٠٠٠');
  eq(saved.price_cap_from_km, 1100, 'بداية السقف اتحفظت ١٬١٠٠ كم');
  eq(saved.min_trip_price, 8000, 'أقل سعر للنقلة اتحفظ ٨٬٠٠٠');
  const kept = L.applyClean({}, {}, bad, { min_km: 120, price_cap_amount: 48000, price_cap_from_km: 900, min_trip_price: 9000 });
  eq(kept.min_km, 120, 'حفظ من غير القيم مابيمسحهاش');
  eq(kept.price_cap_amount, 48000, 'السقف المحفوظ فضل زي ما هو');
  eq(kept.price_cap_from_km, 900, 'بداية السقف المحفوظة فضلت زي ما هي');
  let m1 = ''; try { L.applyClean({}, { price_cap_amount: 20000000 }, bad, {}); } catch (e) { m1 = e.message; }
  ok(/سقف السعر/.test(m1), 'سقف بره المدى مرفوض', m1 || 'عدّى');
  let m2 = ''; try { L.applyClean({}, { min_km: 900 }, bad, {}); } catch (e) { m2 = e.message; }
  ok(/أقل مسافة/.test(m2), 'أقل مسافة بره المدى مرفوضة', m2 || 'عدّت');
  let m3 = ''; try { L.applyClean({}, { price_cap_amount: 5000, min_trip_price: 8000 }, bad, {}); } catch (e) { m3 = e.message; }
  ok(/أكبر من سقف السعر/.test(m3), 'أقل سعر أكبر من السقف مرفوض', m3 || 'عدّى');
  const eff = L.effective({});
  eq(eff.min_km, 100, 'الافتراضي المؤقت: أقل مسافة ١٠٠');
  eq(eff.price_cap_amount, 55000, 'الافتراضي المؤقت: السقف ٥٥٬٠٠٠');
  eq(eff.price_cap_from_km, 1100, 'الافتراضي المؤقت: بداية السقف ١٬١٠٠ كم');
  eq(eff.min_trip_price, 8000, 'الافتراضي المؤقت: أقل سعر للنقلة ٨٬٠٠٠');
  eq(L.effective({ min_km: 50 }).min_km, 100, 'إعداد قديم على ٥٠ بيتحوّل لـ١٠٠');
}

console.log('— ٥) باقي المحرك زي ما هو: خمس حالات قبل وبعد —');
{
  const cases = [
    { km: 100, tons: 30, price: 11550 },
    { km: 120, tons: 30, price: 13650 },
    { km: 150, tons: 30, price: 15450 },
    { km: 300, tons: 30, price: 22950 },
    { km: 1000, tons: 30, price: 44945.12 },
  ];
  for (const c of cases) {
    const before = fakeBase(c.price)({}, c);
    const after = L.applyLimits(CFG, fakeBase(c.price)({}, c), bad);
    eq(after.price, before.price, 'حالة ' + c.km + ' كم: السعر زي ما هو');
    eq(after.exact_price, before.exact_price, 'حالة ' + c.km + ' كم: السعر الدقيق زي ما هو');
  }
}

console.log('— ٦) التركيب على موديول التسعير الحقيقي —');
{
  let P = null;
  const orig = require('node:module')._load;
  try {
    const fakeDb = {
      getSettings: () => ({ lists: { truck_types: ['تريلا'] }, pricing: {} }),
      getRow: () => null,
      bump: () => {},
      audit: () => {},
      db: new Proxy({}, { get: () => () => ({ get: () => null, all: () => [], run: () => ({}) }) }),
    };
    require('node:module')._load = function (request, parent, isMain) {
      if (request === './db') return fakeDb;
      return orig.apply(this, arguments);
    };
    P = require('../pricing');
  } catch (e) {
    console.log('SKIP تركيب المحرك الحقيقي: ' + (e && e.message));
  } finally {
    require('node:module')._load = orig;
  }
  if (P) {
    ok(P.__pricingLimitsInstalled === true, 'الخطاف اتركب وقت تحميل pricing.js');
    const before = { get: P.get, clean: P.clean, quote: P.quote };
    L.install(P, { stored: () => ({}) });
    ok(P.get === before.get && P.clean === before.clean && P.quote === before.quote, 'التركيب تاني مابيغلّفش مرتين (idempotent)');
    const cfg = P.get();
    eq(cfg.min_km, 100, 'PR.get بيرجع أقل مسافة ١٠٠');
    eq(cfg.price_cap_amount, 55000, 'PR.get بيرجع السقف ٥٥٬٠٠٠');
    eq(cfg.price_cap_from_km, 1100, 'PR.get بيرجع بداية السقف ١٬١٠٠ كم');
    eq(cfg.min_trip_price, 8000, 'PR.get بيرجع أقل سعر للنقلة ٨٬٠٠٠');
    const q = (km, tons, extra) => P.quote(Object.assign({}, cfg, extra || {}), { km, tons, choices: { truck: 0 } }, bad);
    const q99 = q(99, 30);
    eq(q99.price, 12500, 'المحرك الحقيقي: ٩٩ كم بتتحسب ١٠٠ = ١٢٬٥٠٠');
    ok(q99.lines.some((x) => /الحد الأدنى 100 كيلو مسافة/.test(x.label)), 'المحرك الحقيقي: سطر الحد الأدنى ظاهر');
    eq(q(60, 30).price, 12500, 'المحرك الحقيقي: ٦٠ كم = ١٢٬٥٠٠');
    eq(q(900, 30).price, 45000, 'المحرك الحقيقي: ٩٠٠ كم × ٣٠ طن = ٤٥٬٠٠٠ (من غير سقف)');
    eq(q(1100, 30).price, 51500, 'المحرك الحقيقي: ١٬١٠٠ كم × ٣٠ طن = ٥١٬٥٠٠ (تحت السقف ⇒ بيفضل)');
    eq(q(1100, 40).price, 68500, 'المحرك الحقيقي: ١٬١٠٠ كم × ٤٠ طن (عربيتين) = ٦٨٬٥٠٠ — تحت سقف ١١٠٬٠٠٠');
    eq(q(1500, 60).price, 110000, 'المحرك الحقيقي: ١٬٥٠٠ كم × ٦٠ طن (عربيتين) ⇒ ١١٠٬٠٠٠');
    eq(q(1400, 30).price, 55000, 'المحرك الحقيقي: ١٬٤٠٠ كم × ٣٠ طن = ٦١٬٥٠٠ ⇒ يتقص لـ٥٥٬٠٠٠');
    eq(q(100, 30).price, 12500, 'المحرك الحقيقي: ١٠٠ كم × ٣٠ طن = ١٢٬٥٠٠');
    eq(q(150, 30).price, 17000, 'المحرك الحقيقي: ١٥٠ كم × ٣٠ طن = ١٧٬٠٠٠ (من غير أي تدخل)');
    eq(q(100, 30, { min_trip_price: 20000 }).price, 20000, 'المحرك الحقيقي: أقل سعر للنقلة بيرفع السعر');
    eq(q(1100, 30, { price_cap_amount: 0 }).price, 51500, 'المحرك الحقيقي: سقف مقفول ⇒ السعر المحسوب');
    // كل سطر جديد بيتولد بلغتين (قاعدة محمد): label عربي + label_en إنجليزي
    const ar = /[\u0600-\u06FF]/;
    const l99 = (q(99, 30).lines || []).find((x) => x.label_en && /Minimum billable distance/.test(x.label_en));
    ok(!!l99 && !ar.test(l99.label_en), 'سطر الحد الأدنى متولّد بالإنجليزي (label_en)');
    const lCap = (q(1400, 30).lines || []).find((x) => x.label_en && /Price cap/.test(x.label_en));
    ok(!!lCap && !ar.test(lCap.label_en), 'سطر السقف متولّد بالإنجليزي (label_en)');
    const lTrip = (q(100, 30, { min_trip_price: 20000 }).lines || []).find((x) => x.label_en && /Minimum trip price/.test(x.label_en));
    ok(!!lTrip && !ar.test(lTrip.label_en), 'سطر أقل سعر للنقلة متولّد بالإنجليزي (label_en)');
  }
}

console.log('— ٧) البطاقة على شكل الـAPI الحقيقي: { config: {...} } —');
{
  // عيب اتكشف على التيست (٢٨ ديسمبر): البطاقة كانت بتقرا cfg[f.key] والرد الحقيقي { config: {...} }،
  // والتيست كان بيستخدم رد مسطّح فعدّى الغلط. هنا الرد بنفس شكل server.js:2093 بالحرف.
  const card = require('../public/pricing-limits-card.js');
  let P2 = null;
  const orig2 = require('node:module')._load;
  try {
    const fakeDb2 = {
      getSettings: () => ({ lists: { truck_types: ['تريلا'] }, pricing: {} }),
      getRow: () => null, bump: () => {}, audit: () => {},
      db: new Proxy({}, { get: () => () => ({ get: () => null, all: () => [], run: () => ({}) }) }),
    };
    require('node:module')._load = function (request) { if (request === './db') return fakeDb2; return orig2.apply(this, arguments); };
    P2 = require('../pricing');
  } finally { require('node:module')._load = orig2; }
  if (!P2) { ok(false, 'محرك التسعير الحقيقي اتحمّل للاختبار', 'مش متاح'); }
  else {
    const cfg0 = P2.get();
    const resp = { config: cfg0, places: P2.placeNames(cfg0), round_steps: P2.ROUND_STEPS, can_edit: true };
    ok(card.cfgOf(resp) === resp.config, 'cfgOf بيقرا الإعداد من جوه config');
    eq(card.cfgOf(resp).min_km, 100, 'البطاقة بتشوف أقل مسافة ١٠٠ من config');
    eq(card.cfgOf(resp).price_cap_amount, 55000, 'البطاقة بتشوف السقف ٥٥٬٠٠٠ من config');
    eq(card.cfgOf(resp).price_cap_from_km, 1100, 'البطاقة بتشوف بداية السقف ١٬١٠٠ كم من config');
    eq(card.cfgOf(resp).min_trip_price, 8000, 'البطاقة بتشوف أقل سعر للنقلة ٨٬٠٠٠ من config');
    eq(card.cfgOf({ min_km: 130 }).min_km, 130, 'رد مسطّح لسه بيتقرا (توافق للخلف)');
    ok(typeof card.cfgOf(null) === 'object', 'رد فاضي مابيكسرش البطاقة');
    const body = card.payloadOf(resp, { min_km: 120, price_cap_from_km: 900, price_cap_amount: 48000, min_trip_price: 9000 });
    ok(body.config === undefined, 'جسم الحفظ مسطّح — مش { config: ... }');
    eq(body.tiers.length, cfg0.tiers.length, 'جسم الحفظ شايل شرائح المسافة');
    eq(body.base_tons, cfg0.base_tons, 'جسم الحفظ شايل الوزن الأساسي');
    eq(resp.config.min_km, 100, 'payloadOf مابيعدّلش الرد الأصلي');
    const savedCfg = P2.clean(body, bad);
    eq(savedCfg.min_km, 120, 'السيرفر (PR.clean) استقبل أقل مسافة ١٢٠ من جسم البطاقة');
    eq(savedCfg.price_cap_amount, 48000, 'السيرفر استقبل السقف ٤٨٬٠٠٠');
    eq(savedCfg.price_cap_from_km, 900, 'السيرفر استقبل بداية السقف ٩٠٠ كم');
    eq(savedCfg.min_trip_price, 9000, 'السيرفر استقبل أقل سعر للنقلة ٩٬٠٠٠');
    eq(JSON.stringify(savedCfg.tiers), JSON.stringify(cfg0.tiers), 'الشرائح مالمستهاش');
    eq(savedCfg.base_tons, cfg0.base_tons, 'الوزن الأساسي مالمستهوش');
    eq(JSON.stringify(savedCfg.weight_tiers), JSON.stringify(cfg0.weight_tiers), 'شرائح الوزن مالمستهاش');
    let mOld = '';
    try { P2.clean({ config: cfg0, places: [], round_steps: P2.ROUND_STEPS, can_edit: true }, bad); } catch (e) { mOld = e.message; }
    ok(!!mOld, 'الشكل القديم (بعت الرد كله) بيترفض من السيرفر — العيب مايتكررش', mOld || 'عدّى');
  }
}

console.log('— ٨) سعر العميل من المكوّنات (قرار محمد 282180975) —');
{
  // سعر العميل = سعر المورد + عمولتنا + كل الإضافات · وc_rate بقى ناتج مش أساس
  const base = { hasC: true, hasS: true, qty: 30, qtyS: 30, s_rate: 1000, c_rate: 1500, commission_pct: 0.07, c_overnight: 500, c_det: 0, c_road: 0, c_div: 0 };
  const cp = (x) => L.clientPrice(Object.assign({}, base, x || {}));

  // ١) فرع components
  const c1 = cp();
  eq(c1.source, 'components', 'الفرع: components');
  eq(c1.supplier_net, 30000, 'صافي سعر المورد = ٣٠ × ١٠٠٠ = ٣٠٬٠٠٠');
  eq(c1.commission_amt, 2100, 'العمولة ٧٪ على سعر المورد = ٢٬١٠٠ (مش على نولون العميل)');
  eq(c1.client_price, 32600, 'سعر العميل = ٣٠٬٠٠٠ + ٢٬١٠٠ + ٥٠٠ = ٣٢٬٦٠٠');
  eq(c1.c_rate_eff, 1086.67, 'النولون الناتج = ٣٢٬٦٠٠ ÷ ٣٠ = ١٬٠٨٦٫٦٧');

  // ٢) الإعداد مقفول ⇒ الطريقة القديمة بالحرف (qty × c_rate + إضافات + عمولة)
  const off = cp({ components: false, commission_amt: 2000 });
  eq(off.source, 'manual', 'الإعداد مقفول ⇒ manual');
  eq(off.client_price, 47500, 'الطريقة القديمة: ٣٠ × ١٥٠٠ + ٥٠٠ + ٢٬٠٠٠ = ٤٧٬٥٠٠');
  for (const t of [{ c_rate: 1200, commission_amt: 0, c_overnight: 0 }, { c_rate: 980.5, commission_amt: 700, c_overnight: 900, c_det: 400 }, { c_rate: 3000, commission_amt: 1500, c_road: 250 }]) {
    const x = Object.assign({}, base, t, { components: false });
    eq(L.clientPrice(x).client_price, Math.round((30 * x.c_rate + (+x.c_overnight || 0) + (+x.c_det || 0) + (+x.c_road || 0) + (+x.c_div || 0) + x.commission_amt) * 100) / 100, 'مقفول: نفس معادلة الكود القديمة بالحرف (' + x.c_rate + ')');
  }

  // ٣) مفيش جانب مورد ⇒ الطريقة القديمة (مفيش مكوّنات تُبنى)
  const noS = cp({ hasS: false, commission_amt: 0 });
  eq(noS.source, 'manual', 'مفيش مورد ⇒ manual');
  eq(noS.client_price, 45500, 'مفيش مورد: السعر بالطريقة القديمة');

  // ٤) مفيش جانب عميل ⇒ لا سعر
  const noC = cp({ hasC: false });
  eq(noC.source, 'none', 'مفيش عميل ⇒ none');
  eq(noC.client_price, null, 'مفيش عميل: مفيش سعر');

  // ٥) نقلة مقفولة مالياً: أرقامها المثبتة ما تتغيّرش مهما اتغيرت المكوّنات
  const closedA = cp({ closed: true, s_rate: 1000, commission_pct: 0.07 });
  const closedB = cp({ closed: true, s_rate: 4000, commission_pct: 0.5, qtyS: 60 });
  eq(closedA.source, 'closed', 'الفرع: closed');
  eq(closedA.client_price, 45500, 'المقفولة: السعر المثبت ٤٥٬٥٠٠');
  eq(closedB.client_price, closedA.client_price, 'المقفولة: تغيير سعر المورد والعمولة بعدها ما بيغيّرش السعر');
  eq(closedB.c_rate_eff, 1500, 'المقفولة: النولون المثبت زي ما هو');

  // ٦) c_rate خرج من البناء: تغييره لوحده ما بيغيّرش السعر في وضع المكوّنات
  eq(cp({ c_rate: 1200 }).client_price, c1.client_price, 'تغيير c_rate لوحده ما بيغيّرش سعر المكوّنات');
  eq(cp({ c_rate: 9000 }).c_rate_eff, c1.c_rate_eff, 'تغيير c_rate ما بيغيّرش النولون الناتج');

  // ٧) عمولة مبلغ مكتوب (مش نسبة)
  const fixed = cp({ commission_pct: 0, commission: 2000 });
  eq(fixed.commission_amt, 2000, 'عمولة مبلغ مكتوب = ٢٬٠٠٠');
  eq(fixed.client_price, 32500, 'بمبلغ مكتوب: ٣٠٬٠٠٠ + ٢٬٠٠٠ + ٥٠٠ = ٣٢٬٥٠٠');

  // ٨) كمية المورد مقطوعة (qtyS مختلفة عن كمية العميل)
  const lump = cp({ qtyS: 1, s_rate: 30000, commission_pct: 0.07, c_overnight: 0 });
  eq(lump.supplier_net, 30000, 'كمية المورد ١ × ٣٠٬٠٠٠ = ٣٠٬٠٠٠');
  eq(lump.client_price, 32100, 'المورد مقطوع: ٣٠٬٠٠٠ + ٢٬١٠٠ = ٣٢٬١٠٠');
  eq(lump.c_rate_eff, 1070, 'النولون الناتج ٣٢٬١٠٠ ÷ ٣٠ = ١٬٠٧٠');

  // ٩) كل الإضافات داخلة
  const allx = cp({ c_overnight: 500, c_det: 1200, c_road: 300, c_div: 100 });
  eq(allx.client_price, 34200, 'الإضافات الأربعة داخلة: ٣٠٬٠٠٠ + ٢٬١٠٠ + ٢٬١٠٠ = ٣٤٬٢٠٠');

  // ١٠) التقريب منزلتين
  const frac = cp({ qty: 3, qtyS: 3, s_rate: 1000, commission_pct: 0.07, c_overnight: 0.005 });
  eq(frac.client_price, 3210.01, 'التقريب منزلتين (٣٢١٠٫٠٠٥ ⇒ ٣٢١٠٫٠١)');
}

console.log(fails ? ('\nFAILED ' + fails) : '\nALL OK');
process.exit(fails ? 1 : 0);
