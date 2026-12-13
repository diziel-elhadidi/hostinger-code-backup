'use strict';
// EX-124: دالة السعر الواحدة. كل رقم للعميل أو المورد يطلع من هنا، ومعاه تفصيل البنود.
//   الترتيب: (١) لو الوجهة دولية وفي جدول intl_rates ← سعر الجدول (مدى أو رقم)
//            (٢) داخلي ← المعادلة (شرائح المسافة × الوزن المفوتر × المعاملات) + البنود
//            (٣) أي بند ناقص أو مدى محتاج اختيار ← manual_required مع السبب، ومفيش تخمين
// مفيش تحويل عملة، ومفيش هامش، ومفيش تقريب غير r2.
const D = require('./db');
const M = require('./meta');

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const N = (v) => (v == null || v === '' || !Number.isFinite(+v)) ? 0 : +v;
const norm = (s) => String(s == null ? '' : s).replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\/\\\-_,،.]/g, ' ').replace(/\s+/g, ' ').trim();

const FREE_HOURS_PER_STAGE = 6;   // قرار محمد 2026-12-12: ٦ ساعات مجانية لكل مرحلة
const BLOCK_HOURS = 6;            // وبعدها بلوك ٦ ساعات
const BLOCK_AMOUNT = 500;         // ٥٠٠ لكل بلوك مبدوء — إعداد افتراضي قابل للاتفاق لكل نقلة

function blocks(hours, freeHours, blockHours, amount) {
  const over = N(hours) - N(freeHours);
  if (!(over > 0)) return { over: 0, blocks: 0, amount: 0 };
  const b = Math.ceil(over / blockHours - 1e-9);
  return { over: r2(over), blocks: b, amount: r2(b * amount) };
}

function intlRate(destKey, day) {
  try {
    const row = D.db.prepare("SELECT * FROM intl_rates WHERE dest_key=? AND COALESCE(superseded_by,0)=0 AND effective_date<=? ORDER BY effective_date DESC, id DESC LIMIT 1").get(norm(destKey), day || new Date().toISOString().slice(0, 10));
    return row || null;
  } catch (e) { return null; }
}

// عطلة الدولي — طريقتين بس:
//   (١) سماح ثابت محسوب (ليبيا ٨ · رفح ٣ أو ٢ حسب مكان التحميل) — بيتحسب من loaded_at
//   (٢) مدة متفق عليها (agreed_days يدخلها موظف اتفاق العميل والمورد) — مفيش قيمة افتراضية
// والاتنين بعدهم: الأيام الزيادة × سعر اليوم. أي جزء ناقص = manual_required مش تخمين.
// محافظات بحري (الدلتا + القاهرة الكبرى + الإسكندرية) — قرار محمد: رفح ٣ أيام لو التحميل من أي مكان بحري
const BAHARY = ['القاهره','الجيزه','القليوبيه','الاسكندريه','البحيره','الغربيه','المنوفيه','كفر الشيخ','دمياط','الدقهليه','الشرقيه','بورسعيد'];
function isBahary(originKey) { const k = norm(originKey); return !!k && BAHARY.some(b => k.indexOf(b) >= 0); }

function detentionFor(destKey, originKey) {
  let row = null;
  try { row = D.db.prepare('SELECT * FROM intl_detention WHERE dest_key=? ORDER BY effective_date DESC, id DESC LIMIT 1').get(norm(destKey)); } catch (e) { row = null; }
  if (!row) { try { row = D.db.prepare("SELECT * FROM intl_detention WHERE dest_key='*' ORDER BY id DESC LIMIT 1").get(); } catch (e) { row = null; } }
  if (!row) return null;
  let free = row.free_days == null ? null : N(row.free_days);
  let originMatched = true;
  if (row.free_days_by_origin) {
    originMatched = false;
    if (originKey) {
      try { const m = JSON.parse(row.free_days_by_origin); const k = Object.keys(m).find(x => norm(x) === norm(originKey) || norm(originKey).indexOf(norm(x)) >= 0); if (k) { free = N(m[k]); originMatched = true; } } catch (e) {}
      if (!originMatched && isBahary(originKey)) originMatched = true;   // بحري = free_days الافتراضي للوجهة
    }
  }
  return { free_days: free, origin_matched: originMatched, by_origin: row.free_days_by_origin || null, amount: N(row.amount), currency: String(row.currency || '').toUpperCase(), source: row.source || null, note: row.note || null };
}

// العطلة = الأيام بعد السماح × سعر اليوم. السماح بالساعات: ساعة زيادة = يوم.
function detentionAmount(det, loadedAt, agreedDays) {
  if (!det) return { amount: null, manual_required: true, reason: 'مفيش صف عطلة للوجهة' };
  let free = det.free_days;
  if (det.by_origin && !det.origin_matched) return { amount: null, manual_required: true, reason: 'مكان التحميل مش محدد (رفح: ٣ أيام من القاهرة/بحري و٢ من العريش)' };
  if (free == null) {
    const ag = (agreedDays == null || agreedDays === '') ? null : N(agreedDays);
    if (ag == null) return { amount: null, manual_required: true, reason: 'العميل يحدد عدد الأيام بالاتفاق مع المورد — agreed_days فاضية' };
    free = ag;
  }
  const t = loadedAt ? Date.parse(String(loadedAt)) : NaN;
  if (!Number.isFinite(t)) return { amount: null, manual_required: true, reason: 'وقت التحميل الفعلي مش مسجل — العطلة متحسبتش' };
  const hours = (Date.now() - t) / 3600000;
  const freeH = free * 24;
  const over = hours - freeH;
  if (!(over > 1 / 60)) return { amount: 0, days: 0, hours: r2(hours), free_hours: freeH, free_days_used: free, currency: det.currency, manual_required: false };
  const days = Math.floor(over / 24 + 1e-9);   // أيام كاملة بعد السماح (يوم 15 = صفر · يوم 16 = يوم)
  return { amount: r2(days * det.amount), days, hours: r2(hours), free_hours: freeH, free_days_used: free, currency: det.currency, manual_required: false };
}

// op: كائن النقلة من compute (أو أي كائن فيه الحقول المطلوبة)
// extra: { day, detentionOverride } — day = يوم التسعير (لأسعار الجدول)
function priceOf(op, extra) {
  const o = op || {}; const ex = extra || {};
  const lines = []; const warnings = []; const missing = [];
  const scope = String(o.trip_scope || '').trim() || 'داخلي';
  const cur = String(o.c_cur || 'EGP').toUpperCase();
  const push = (key, label, value, detail) => { lines.push({ key, label, value: r2(value), detail: detail || null }); return r2(value); };

  // ---- ١) الدولي: من جدول الأسعار ----
  if (scope === 'دولي' || scope === 'رفح') {
    const key = o.to_place_name || o.to_place || '';
    const rate = key ? intlRate(key, ex.day) : null;
    if (!rate) {
      return { scope, currency: cur, total: null, lines, warnings, manual_required: true,
        reason: key ? `مفيش سعر في جدول النقل الدولي للوجهة «${key}»` : 'وجهة النقلة مش محددة — مفيش سعر' };
    }
    const c = rate.currency;
    const min = N(rate.amount_min), max = N(rate.amount_max);
    push('intl_rate', `سعر الوجهة ${rate.destination}`, max, `${rate.country} · ${c} · ساري من ${rate.effective_date}`);
    if (rate.note) warnings.push(rate.note);
    if (min !== max) {
      warnings.push(`السعر مدى ${min} – ${max} ${c} — الموظف يختار جوه المدى`);
      return { scope, currency: c, total: null, total_min: r2(min), total_max: r2(max), lines, warnings, manual_required: true, reason: 'السعر مدى محتاج تحديد' };
    }
    { // EX-124: العطلة الدولية بند منفصل بعملته — مش بتتضاف على سعر النقل
      const det = detentionFor(key, o.from_region || o.from_place || '');
      const da = detentionAmount(det, o.loaded_at, o.agreed_days);
      if (da.manual_required) warnings.push('عطلة الوجهة: ' + da.reason);
      else if (da.amount > 0) lines.push({ key: 'intl_detention', label: 'عطلة الوجهة', value: da.amount, detail: `${da.days} يوم بعد ${da.free_days_used} يوم سماح × ${det.amount} ${det.currency}`, currency: det.currency, separate: true });
    }
    return { scope, currency: c, total: r2(max), lines, warnings, manual_required: false };
  }

  // ---- ١ب) الخط في قايمة الأسعار المحلية ← سعره الثابت (مش بيتحسب بالشرائح) ----
  {
    const fk = norm(o.from_place || o.from_place_name || ''), tk = norm(o.to_place || o.to_place_name || '');
    let rr = null;
    if (fk && tk) { try { rr = D.db.prepare('SELECT * FROM domestic_routes WHERE from_key=? AND to_key=? ORDER BY effective_date DESC, id DESC LIMIT 1').get(fk, tk); } catch (e) { rr = null; } }
    if (rr) {
      const tons = N(o.tons) || N(o.qty_plan) || 30;
      const wf = 1 + 0.0075 * Math.max(0, tons - 30);   // تدرّج الوزن في الشيت: +٠٫٧٥٪ لكل طن فوق ٣٠
      const p = r2(N(rr.price30) * wf);
      push('route_rate', `سعر الخط ${rr.from_place} → ${rr.to_place}`, p, `${rr.km} كم · سعر ٣٠ طن ${rr.price30} · وزن ${tons} طن`);
      if (tons !== 30) warnings.push('الوزن مختلف عن ٣٠ طن — اتطبّق تدرّج الشيت (+٠٫٧٥٪ لكل طن)');
      return { scope, currency: cur, total: p, lines, warnings, manual_required: false, source: 'rate_list' };
    }
  }

  // ---- ٢) الداخلي: المعادلة ----
  let base = null;
  try {
    const P = require('./pricing'); const cfg = P.get();
    const km = N(o.distance_km) || (o.km != null ? N(o.km) : 0);
    const tons = N(o.tons) || N(o.qty_plan);
    if (km > 0 && tons > 0) {
      const q = P.quote(cfg, { km, tons, truck_type: o.truck_type || o.truckType || undefined }, (m) => { throw new Error(m); });
      base = { price: N(q.price), km, tons, truck: q.truck || '' };
    }
  } catch (e) { missing.push('حساب الشرائح: ' + e.message); }
  if (!base) {
    if (!missing.length) missing.push('المسافة أو الوزن ناقص على النقلة');
    return { scope, currency: cur, total: null, lines, warnings, manual_required: true, reason: missing.join(' · ') };
  }
  let total = push('base', 'الوزن × المسافة × المعامل', base.price, `${base.tons} طن · ${base.km} كم · ${base.truck || 'بدون نوع'}`);

  // المدة: الداخلي الوقت مش بند سعر — البند بيتحسب كعطلة لكل مرحلة
  push('duration', 'المدة (١٢ ساعة)', 0, 'الداخلي: الوقت مش بند سعر — الفلوس تبدأ بعد ٦ ساعات سماح لكل مرحلة');

  // مصروفات على النقلة (لو الحقول موجودة) — غير كده تتحسب صفر مع تحذير
  const exp = [['x_road', 'مصروفات الطريق'], ['x_load', 'الحمولة'], ['x_unload', 'التفريغ'], ['x_permit', 'التصاريح']];
  let expMissing = [];
  for (const [k, label] of exp) {
    if (o[k] == null || o[k] === '') { expMissing.push(label); continue; }
    total += push(k, label, N(o[k]));
  }
  if (expMissing.length) warnings.push('بنود مش مسجلة على النقلة (اتحسبت صفر): ' + expMissing.join(' · '));

  // العطلة: لكل مرحلة ٦ ساعات سماح ثم ٥٠٠ لكل ٦ ساعات مبدوءة
  const blkAmount = N(o.det_block_amount) || BLOCK_AMOUNT;
  const stages = [['load', 'عطلة التحميل', o.det_load_hours], ['unload', 'عطلة التفريغ', o.det_unload_hours]];
  let detTotal = 0;
  for (const [k, label, hrs] of stages) {
    if (hrs == null || hrs === '') continue;
    const b = blocks(hrs, FREE_HOURS_PER_STAGE, BLOCK_HOURS, blkAmount);
    if (b.blocks > 0) { detTotal += b.amount; push('det_' + k, label, b.amount, `${b.over} ساعة زيادة · ${b.blocks} بلوك × ${blkAmount}`); }
    else push('det_' + k, label, 0, `${N(hrs)} ساعة — داخل السماح`);
  }
  if (!detTotal) { /* صفر عطلة */ }
  total += detTotal;

  if (!o.zone) warnings.push('معامل المنطقة فاضي — السعر محسوب بالشرائح بس');
  return { scope, currency: cur, total: r2(total), lines, warnings, manual_required: false };
}

module.exports = { priceOf, blocks, intlRate, detentionFor, detentionAmount, FREE_HOURS_PER_STAGE, BLOCK_HOURS, BLOCK_AMOUNT };
