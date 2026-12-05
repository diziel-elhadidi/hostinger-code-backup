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
  ['العبور', 30.23, 31.48], ['بدر', 30.14, 31.72], ['العلمين', 30.83, 28.95], ['كوم أمبو', 24.47, 32.95], ['إدفو', 24.98, 32.87], ['نجع حمادي', 26.05, 32.24], ['توشكى', 22.78, 31.48], ['شرق العوينات', 22.58, 28.72], ['أبو سمبل', 22.34, 31.63]];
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
    min_price: 0, round_to: 50, spread: 0, road_factor: 1.25, routes: [],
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
    return { id, name, ask: !!x.ask, options: ops.map((o, j) => ({ label: txt(o.label, `العامل (${name}) الاختيار ${j + 1}`, 40), mult: num(o.mult ?? 1, `العامل (${name}): المعامل`, 0.1, 10), add: num(o.add ?? 0, `العامل (${name}): الإضافة`, -1e6, 1e6) })) }; });
  out.min_price = num(b.min_price ?? 0, 'أقل سعر', 0, 1e7); out.round_to = num(b.round_to ?? 0, 'التقريب', 0, 100); if (!ROUND_STEPS.includes(out.round_to)) throw bad('التقريب: اختر من القائمة');
  out.spread = num(b.spread ?? 0, 'هامش النطاق', 0, 0.5); out.road_factor = num(b.road_factor ?? 1.25, 'معامل الطريق', 1, 2);
  const rs = Array.isArray(b.routes) ? b.routes : []; if (rs.length > 500) throw bad('المسافات المسجلة: 500 مسار بحد أقصى');
  out.routes = rs.map((r, i) => ({ from: txt(r.from, `المسار ${i + 1} (من)`, 40), to: txt(r.to, `المسار ${i + 1} (إلى)`, 40), km: num(r.km, `المسار ${i + 1} (كم)`, 1, 5000) }));
  out.note = String(b.note ?? '').trim().slice(0, 300);
  return out;
}

// ---------- المسافة ----------
const norm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
function placeNames(cfg) { const names = PLACES.map(p => p[0]); const seen = new Set(names.map(norm)); for (const r of cfg.routes || []) for (const n of [r.from, r.to]) if (!seen.has(norm(n))) { seen.add(norm(n)); names.push(n); } return names; }
function distance(cfg, from, to) {
  const a = norm(from), b = norm(to); if (!a || !b) return null; if (a === b) return { km: 0, exact: true };
  const r = (cfg.routes || []).find(x => (norm(x.from) === a && norm(x.to) === b) || (norm(x.from) === b && norm(x.to) === a)); if (r) return { km: r.km, exact: true };
  const pa = PLACES.find(p => norm(p[0]) === a), pb = PLACES.find(p => norm(p[0]) === b); if (!pa || !pb) return null;
  const rad = Math.PI / 180, dLat = (pb[1] - pa[1]) * rad, dLng = (pb[2] - pa[2]) * rad; const x = Math.sin(dLat / 2) ** 2 + Math.cos(pa[1] * rad) * Math.cos(pb[1] * rad) * Math.sin(dLng / 2) ** 2;
  const air = 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)); return { km: Math.max(5, Math.round(air * (cfg.road_factor || 1.25) / 5) * 5), exact: false };
}

// ---------- الحساب ----------
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
function quote(cfg, input, bad) {
  const posNum = (v, l, max) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? +v : NaN); if (!Number.isFinite(n) || n <= 0 || n > max) throw bad(`${l}: اكتب رقم أكبر من صفر`); return n; };
  const tons = posNum(input.tons, 'الوزن بالطن', 1000);
  let kmIn, exact = true, auto = false;
  if (input.km !== undefined && input.km !== null && input.km !== '') kmIn = posNum(input.km, 'المسافة بالكيلومتر', 10000);
  else { const d = distance(cfg, input.from, input.to); if (!d) throw bad('اكتب المسافة بالكيلومتر، أو اختر مكان التحميل ومكان التسليم من القائمة'); if (!(d.km > 0)) throw bad('مكان التحميل ومكان التسليم لازم يكونوا مختلفين'); kmIn = d.km; exact = d.exact; auto = true; }
  const km = Math.max(kmIn, cfg.min_km || 0); const lines = [];
  // شرائح المسافة التصاعدية
  let prev = 0, perTon = 0; const slabs = [];
  cfg.tiers.forEach((t, i) => { const last = i === cfg.tiers.length - 1; const end = t.upto === null || (last && km > t.upto) ? Infinity : t.upto; const seg = Math.max(0, Math.min(km, end) - prev);
    if (seg > 0) { const amt = seg * t.rate; perTon += amt; slabs.push({ from: prev, to: Math.min(km, end), km: seg, rate: t.rate, amount: r2(amt) }); } prev = t.upto === null ? prev : Math.max(prev, t.upto); });
  perTon = r2(perTon); const base = r2(perTon * cfg.base_tons);
  // معامل الوزن
  let wf = 1; const extra = Math.max(0, tons - cfg.base_tons);
  if (extra > 0) { let p = cfg.base_tons; cfg.weight_tiers.forEach((t, i) => { const last = i === cfg.weight_tiers.length - 1; const end = t.upto === null || (last && tons > t.upto) ? Infinity : t.upto; const seg = Math.max(0, Math.min(tons, end) - p); if (seg > 0) wf += seg * t.pct; p = t.upto === null ? p : Math.max(p, t.upto); }); }
  let price = base * wf;
  lines.push({ label: 'سعر الطن من شرائح المسافة', detail: `${km} كم`, value: perTon }); lines.push({ label: `السعر عند الوزن الأساسي (${cfg.base_tons} طن)`, detail: `${perTon} × ${cfg.base_tons}`, value: base });
  if (wf !== 1) lines.push({ label: `زيادة الوزن (${r2(extra)} طن فوق الأساسي)`, detail: `× ${+wf.toFixed(4)}`, value: r2(price) });
  // السولار
  const fu = cfg.fuel || {}; if (fu.on && fu.base > 0 && fu.current > 0) { const ff = 1 + fu.share * (fu.current / fu.base - 1); price *= ff; lines.push({ label: 'تعديل السولار', detail: `× ${+ff.toFixed(4)} (السولار ${fu.current} بدل ${fu.base})`, value: r2(price) }); }
  // باقي العوامل
  const choices = input.choices && typeof input.choices === 'object' ? input.choices : {}; let adds = 0; const picked = {};
  for (const f of cfg.factors || []) { let ix = 0; if (f.ask && choices[f.id] !== undefined) { ix = Math.trunc(+choices[f.id]); if (!(ix >= 0 && ix < f.options.length)) throw bad(`${f.name}: اختيار غير صحيح`); }
    const o = f.options[ix]; picked[f.id] = ix; if (o.mult !== 1) { price *= o.mult; lines.push({ label: `${f.name}: ${o.label}`, detail: `× ${o.mult}`, value: r2(price) }); } if (o.add) { adds += o.add; lines.push({ label: `${f.name}: ${o.label}`, detail: `${o.add > 0 ? '+' : '−'} ${Math.abs(o.add)} جنيه`, value: r2(price + adds) }); } }
  price += adds; if (cfg.min_price > 0 && price < cfg.min_price) { price = cfg.min_price; lines.push({ label: 'أقل سعر للرحلة', detail: '', value: r2(price) }); }
  const step = cfg.round_to || 0; const rnd = (v) => step > 0 ? Math.round(v / step) * step : r2(v); const total = rnd(Math.max(0, price));
  const sp = cfg.spread || 0; const out = { km: kmIn, km_charged: km, km_exact: exact, km_auto: auto, tons, tons_charged: Math.max(tons, cfg.base_tons), price: total, per_ton: r2(total / tons), exact_price: r2(price), picked, note: cfg.note || '' };
  if (sp > 0) { out.low = rnd(total * (1 - sp)); out.high = rnd(total * (1 + sp)); }
  out.slabs = slabs; out.lines = lines; return out;
}

// ما يراه الزائر قبل الدخول
function publicOptions(cfg) {
  if (!cfg.enabled || !cfg.public_on) return { enabled: false };
  return { enabled: true, places: placeNames(cfg), asks: (cfg.factors || []).filter(f => f.ask && f.options.length > 1).map(f => ({ id: f.id, name: f.name, options: f.options.map(o => o.label) })), base_tons: cfg.base_tons, min_km: cfg.min_km, note: cfg.note || '',
    tariff: cfg.show_tariff ? { tiers: cfg.tiers, weight_tiers: cfg.weight_tiers, base_tons: cfg.base_tons, fuel_on: !!(cfg.fuel && cfg.fuel.on) } : null };
}
function publicQuote(cfg, q) { const o = { km: q.km, km_charged: q.km_charged, km_exact: q.km_exact, km_auto: q.km_auto, tons: q.tons, tons_charged: q.tons_charged, price: q.price, per_ton: q.per_ton, note: q.note }; if (q.low !== undefined) { o.low = q.low; o.high = q.high; } if (cfg.show_tariff) { o.slabs = q.slabs; o.lines = q.lines; } return o; }

module.exports = { get, defaults, clean, quote, distance, placeNames, publicOptions, publicQuote, PLACES, ROUND_STEPS };
