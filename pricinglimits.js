'use strict';
// ============================================================================
// pricinglimits.js — ٢٨ ديسمبر ٢٠٢٦
// قرار محمد (رسالة 282022345): «أيوه ده كلامي نفذه مؤقتًا لحين جلسة التسعير»
//
// تلات قيم في محرك التسعير بقت **إعدادات** (settings.pricing) بدل ما تكون أرقام مدفونة:
//   • min_km          أقل مسافة محاسبة = ١٠٠ كم   (الافتراضي القديم كان ٥٠) — أي مسافة أقل بتترفض
//   • price_cap_amount  سقف السعر      = ٥٥٬٠٠٠ ج  (ماكانش فيه سقف خالص)
//   • price_cap_from_km بداية السقف    = ١٬١٠٠ كم (قرار محمد ٢٨ ديسمبر: «السقف هنا لمسافة 1100»)
//                       السقف بيتطبق على النقلة ١٬١٠٠ كم أو أطول، وسقف مش أرضية:
//                       لو السعر المحسوب أقل من السقف، السعر المحسوب هو اللي يمشي.
//   • min_trip_price  أقل سعر للنقلة   = ٨٬٠٠٠ ج   (ماكانش فيه؛ أقرب حاجة كانت أرضية الوزن)
//
// كلها مؤقتة لحد جلسة التسعير، وبتتعدل من شاشة التسعير. اللي هنا افتراضي بيتحط
// لما الإعداد يكون فاضي بس — مفيش رقم منها مكتوب جوه مسار الحساب.
// باقي المحرك (شرائح المسافة · أرضية الوزن · التقريب · الطريق الوعر · معامل الطريق ·
// معامل السولار · طبقة البيع) ما اتلمسش خالص.
//
// كل سطر جديد بيتولد بلغتين: label (عربي) وlabel_en (إنجليزي) — الترجمة كمرحلة مؤجلة،
// بس الجديد مايتولدش بلغة واحدة (قاعدة محمد).
// الملف مستقل: مفيش require جواه، عشان يتختبر من غير قاعدة بيانات.
// ============================================================================

const DEFAULTS = { min_km: 100, price_cap_amount: 55000, price_cap_from_km: 1100, min_trip_price: 8000 };
// الافتراضي القديم لأقل مسافة في pricing.js:99 — أي إعداد محفوظ لسه عليه بيتحوّل للجديد (ترحيل مؤقت)
const OLD_MIN_KM = 50;
const LIMITS = {
  min_km: { label: 'أقل مسافة محاسبة (كم)', min: 0, max: 500 },
  price_cap_amount: { label: 'سقف السعر (جنيه)', min: 0, max: 1e7 },
  price_cap_from_km: { label: 'بداية تطبيق السقف (كم)', min: 0, max: 10000 },
  min_trip_price: { label: 'أقل سعر للنقلة (جنيه)', min: 0, max: 1e7 },
};

const has = (v) => v !== undefined && v !== null && v !== '';
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const bad400 = (m) => { const e = new Error(m); e.status = 400; return e; };

function number(v, label, min, max, bad) {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? +v : NaN);
  if (!Number.isFinite(n) || n < min || n > max) throw (bad || bad400)(label + ': اكتب رقم بين ' + min + ' و ' + max);
  return n;
}

// الإعداد الفعّال: أي مفتاح فاضي (أو لسه على الافتراضي القديم ٥٠) ياخد القيمة المؤقتة
function effective(cfg) {
  const c = Object.assign({}, cfg || {});
  if (!has(c.min_km)) c.min_km = DEFAULTS.min_km;
  else if (+c.min_km === OLD_MIN_KM) c.min_km = DEFAULTS.min_km;
  if (!has(c.price_cap_amount)) c.price_cap_amount = DEFAULTS.price_cap_amount;
  if (!has(c.price_cap_from_km)) c.price_cap_from_km = DEFAULTS.price_cap_from_km;
  if (!has(c.min_trip_price)) c.min_trip_price = DEFAULTS.min_trip_price;
  c.min_km = +c.min_km || 0;
  c.price_cap_amount = +c.price_cap_amount || 0;
  c.price_cap_from_km = +c.price_cap_from_km || 0;
  c.min_trip_price = +c.min_trip_price || 0;
  return c;
}

// بعد clean الأصلي: تحقق + تثبيت القيم التلاتة في الإعداد اللي بيتحفظ.
// أي قيمة مش في الطلب بتاخد المحفوظ الحالي، ولو مفيش محفوظ بتاخد الافتراضي.
function applyClean(out, body, bad, stored) {
  const b = body || {};
  const cur = effective(Object.assign({}, (stored && typeof stored === 'object') ? stored : {}, out || {}));
  const pick = (k) => (has(b[k]) ? b[k] : (has(out[k]) ? out[k] : cur[k]));
  out.min_km = number(pick('min_km'), LIMITS.min_km.label, LIMITS.min_km.min, LIMITS.min_km.max, bad);
  out.price_cap_amount = number(pick('price_cap_amount'), LIMITS.price_cap_amount.label, LIMITS.price_cap_amount.min, LIMITS.price_cap_amount.max, bad);
  out.price_cap_from_km = number(pick('price_cap_from_km'), LIMITS.price_cap_from_km.label, LIMITS.price_cap_from_km.min, LIMITS.price_cap_from_km.max, bad);
  out.min_trip_price = number(pick('min_trip_price'), LIMITS.min_trip_price.label, LIMITS.min_trip_price.min, LIMITS.min_trip_price.max, bad);
  if (out.price_cap_amount > 0 && out.min_trip_price > out.price_cap_amount) {
    throw (bad || bad400)('أقل سعر للنقلة (' + out.min_trip_price + ') أكبر من سقف السعر (' + out.price_cap_amount + ') — راجع الرقمين');
  }
  return out;
}

// بعد quote الأصلي: رفض المسافة الأقل من الحد، وتطبيق أقل سعر للنقلة والسقف على السعر النهائي.
// بيعدّل نفس الحقول المشتقة اللي الحاسبة بتعرضها (سعر الطن · السعر بالعملة · الهامش · النطاق).
function applyLimits(cfg, out, bad) {
  if (!out || out.on_request || out.ok === false) return out;
  const c = effective(cfg);
  const kmIn = +out.km || 0;
  const before = +out.price || 0;
  let price = before;
  const lines = Array.isArray(out.lines) ? out.lines : (out.lines = []);
  // قرار محمد ٢٨ ديسمبر (رسالة 282085226): الحد الأدنى ١٠٠ كم — المسافة الأقل بتتحسب ١٠٠ (تعويض لأعلى)، مش رفض
  if (c.min_km > 0 && kmIn > 0 && kmIn < c.min_km) {
    lines.push({ label: 'الحد الأدنى ' + c.min_km + ' كيلو مسافة',
      label_en: 'Minimum billable distance: ' + c.min_km + ' km',
      detail: 'المسافة ' + r2(kmIn) + ' كم بتحسب ' + c.min_km + ' كم',
      detail_en: 'Distance ' + r2(kmIn) + ' km billed as ' + c.min_km + ' km',
      value: r2(out.price) });
  }
  if (c.min_trip_price > 0 && price < c.min_trip_price) {
    price = c.min_trip_price;
    lines.push({ label: 'أقل سعر للنقلة', label_en: 'Minimum trip price',
      detail: 'الحد ' + c.min_trip_price + ' جنيه', detail_en: 'Floor ' + c.min_trip_price + ' EGP',
      value: r2(price) });
  }
  // السقف مربوط بمسافة، وبيتحسب لكل عربية لوحدها (قرار محمد ٢٨ ديسمبر) — وسقف مش أرضية
  const trucks = Math.max(1, Math.trunc(+out.trucks || 1));
  const capApplies = c.price_cap_amount > 0 && (c.price_cap_from_km <= 0 || kmIn >= c.price_cap_from_km);
  const capTotal = capApplies ? r2(c.price_cap_amount * trucks) : 0;
  if (capTotal > 0 && price > capTotal) {
    price = capTotal;
    lines.push({ label: 'سقف السعر (' + c.price_cap_from_km + ' كم أو أكتر، ' + c.price_cap_amount + ' لكل عربية)',
      label_en: 'Price cap (from ' + c.price_cap_from_km + ' km, ' + c.price_cap_amount + ' per truck)',
      detail: trucks > 1 ? trucks + ' عربية × ' + c.price_cap_amount : 'عربية واحدة',
      detail_en: trucks > 1 ? trucks + ' trucks × ' + c.price_cap_amount : 'one truck',
      value: r2(price) });
  }
  if (price !== before) {
    out.price = r2(price);
    const tons = +out.tons || 0;
    if (tons > 0) out.per_ton = r2(out.price / tons);
    const fx = +out.fx_rate || 1;
    out.price_fx = r2(out.price / fx);
    if (tons > 0) out.per_ton_fx = r2(out.price / fx / tons);
    const sp = +c.spread || 0;
    if (sp > 0 && (out.low != null || out.high != null)) {
      const step = +c.round_to || 0;
      const rnd = (v) => (step > 0 ? Math.round(v / step) * step : r2(v));
      out.low = rnd(out.price * (1 - sp));
      out.high = rnd(out.price * (1 + sp));
    }
    if (out.margin && out.margin.egp != null && out.cost && out.cost.total != null) {
      const egp = r2(out.price - out.cost.total);
      const pctv = out.price > 0 ? +(egp / out.price).toFixed(4) : 0;
      out.margin = Object.assign({}, out.margin, { egp, pct: pctv, flag: pctv < (+out.margin.min_pct || 0) ? 'red' : 'ok' });
    }
  }
  out.limits = { min_km: c.min_km, price_cap_amount: c.price_cap_amount, price_cap_from_km: c.price_cap_from_km, min_trip_price: c.min_trip_price, trucks, price_cap_total: capTotal, price_cap_applied: !!(capTotal > 0 && before > capTotal) };
  return out;
}

// ============================================================================
// سعر العميل من المكوّنات — قرار محمد ٢٨ ديسمبر ٢٠٢٦ (رسالة 282180975):
//   «سعر العميل = سعر المورد + عمولتنا + كل الإضافات» و«c_rate يخرج من بناء السعر»
// يعني: العميل مابقاش سعره مبني على نولون مكتوب بإيد (qty × c_rate). بيتبني من:
//   سعر المورد (كمية المورد × نولون المورد) + عمولتنا + إضافات العميل (بياتات · عطلات · طريق · فرق تحويلة)
// وc_rate بقى **ناتج**: الإجمالي ÷ كمية العميل — بيتكتب للعرض والفواتير، مايتقراش كأساس.
// الضريبة مالمستهاش: بتتاخد من الإعدادات على مستوى النقلة/الفاتورة زي ما هي (c_vat_amt).
//
// الحدود اللي مابنعديهاش:
//   • نقلة مقفولة مالياً (closed) أو معتمدة: أرقامها المثبتة ما تتغيّرش — البناء بالمكوّنات للنقلات المفتوحة بس.
//   • مفيش جانب مورد (hasS=false): مفيش مكوّنات، فبترجع للطريقة القديمة.
//   • الإعداد client_price_components مقفول: الطريقة القديمة بالحرف.
// ============================================================================
const mul = (a, b) => (+a || 0) * (+b || 0);
function clientPrice(inp) {
  const x = inp || {};
  const qty = +x.qty > 0 ? +x.qty : 1;
  const qtyS = +x.qtyS > 0 ? +x.qtyS : qty;
  const extras = ['c_overnight', 'c_det', 'c_road', 'c_div'].reduce((a, k) => a + (+x[k] || 0), 0);
  const manualPrice = x.hasC ? r2(mul(qty, x.c_rate) + extras + (+x.commission_amt || 0)) : null;
  const out = { source: 'manual', client_price: manualPrice, commission_amt: x.commission_amt == null ? null : r2(+x.commission_amt), c_rate_eff: x.hasC ? (+x.c_rate || 0) : null, supplier_net: null };
  if (!x.hasC) { out.source = 'none'; return out; }
  if (x.closed) { out.source = 'closed'; return out; }                    // أرقام مقفولة: ما تتلمسش
  if (x.components === false || !x.hasS) return out;                      // الإعداد مقفول أو مفيش مورد
  const supplierNet = mul(qtyS, x.s_rate);
  const pct = +x.commission_pct || 0;
  const comm = pct !== 0 ? mul(supplierNet, pct) : (+x.commission || 0);   // العمولة على سعر المورد، مش على نولون فيه عمولة
  out.supplier_net = r2(supplierNet);
  out.commission_amt = r2(comm);
  out.client_price = r2(supplierNet + comm + extras);
  out.c_rate_eff = qty > 0 ? r2(out.client_price / qty) : out.client_price;
  out.source = 'components';
  return out;
}

// التركيب على موديول التسعير: بنلفّ الدوال المصدّرة (get · clean · quote) من غير ما نلمس
// جوه أي دالة أصلية. أي حاجة بتستدعي PR.get/PR.clean/PR.quote بتاخد النسخة الملفوفة.
function install(P, opts) {
  const o = opts || {};
  if (!P || P.__pricingLimitsInstalled) return P;
  // المصدر الافتراضي للقيم المحفوظة: settings.pricing (نفس موديول db بتاع المشروع)
  const stored = typeof o.stored === 'function' ? o.stored
    : () => { try { return (require('./db').getSettings() || {}).pricing || {}; } catch (e) { return {}; } };
  const baseQuote = P.quote, baseClean = P.clean, baseGet = P.get;
  const asBad = (bad) => (typeof bad === 'function' ? bad : bad400);
  P.get = function getWithLimits() { return effective(baseGet()); };
  P.clean = function cleanWithLimits(body, bad) { return applyClean(baseClean(body, asBad(bad)), body, asBad(bad), stored()); };
  P.quote = function quoteWithLimits(cfg, input, bad) {
    const c = effective(Object.assign({}, cfg || {}));
    return applyLimits(c, baseQuote(c, input, asBad(bad)), asBad(bad));
  };
  P.__pricingLimitsInstalled = true;
  return P;
}

module.exports = { DEFAULTS, LIMITS, OLD_MIN_KM, effective, applyClean, applyLimits, clientPrice, install };
