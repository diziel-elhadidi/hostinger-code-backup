'use strict';
// ============================================================================
// delaycomp.js — UJ-CP-8: تعويض تأخير التسليم للعميل.
//
// المشكلة اللي بيحلها: النظام بيحسب بيات/عطلة (تحصيل من العميل على الانتظار) وغرامة تأخير سداد،
// بس **مفيش** حساب تعويض للعميل عن تأخير التسليم نفسه عن الميعاد المتفق عليه.
//
// القاعدة: التعويض = أيام التأخير **بعد مهلة** × سعر اليوم، بسقف اختياري.
// الأيام بتتحسب على الميعاد المتفق عليه (`deliver_by`) مقابل التسليم الفعلي (`delivery_date`).
// التأخير الجزئي بيتحسب باليوم الكامل (يوم التأخير يبدأ بعد نهاية يوم الميعاد).
//
// **الأرقام قرار محمد** — عشان كده الافتراضي صفر = التعويض مطفّي (صفر تغيير في الفلوس لحد ما يتحدد):
//   settings.delay_comp_per_day (جنيه/يوم) · settings.delay_comp_grace_days · settings.delay_comp_cap
//
// الدالة النقية هي المصدر الوحيد: compute().
// ============================================================================
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const DAY = 86400000;
const d0 = (v) => String(v || '').slice(0, 10);
const parse = (v) => { const s = d0(v); const t = Date.parse(s + 'T00:00:00Z'); return isNaN(t) ? null : t; };

// days_late: عدد الأيام الكاملة بعد الميعاد المتفق عليه (٠ لو اتسلّم في الميعاد أو بدري)
function daysLate(promised, delivered) {
  const a = parse(promised), b = parse(delivered);
  if (a == null || b == null) return null;
  return Math.max(0, Math.round((b - a) / DAY));
}

function compute(trip, settings) {
  const s = settings || {};
  const rate = r2(N(s.delay_comp_per_day));
  const grace = Math.max(0, Math.floor(N(s.delay_comp_grace_days)));
  const cap = r2(N(s.delay_comp_cap));
  const promised = d0(trip && (trip.deliver_by || trip.promised_date));
  const delivered = d0(trip && (trip.delivery_date || trip.delivered_at));
  const out = { promised, delivered, days_late: null, chargeable_days: 0, rate, grace_days: grace, cap, amount: 0, enabled: rate > 0, reason: '' };
  if (!promised || !delivered) { out.reason = 'ميعاد التسليم أو تاريخ التسليم مش مسجل — مفيش تعويض'; return out; }
  const late = daysLate(promised, delivered);
  out.days_late = late;
  if (late == null) { out.reason = 'تاريخ غير صالح'; return out; }
  if (!(rate > 0)) { out.reason = 'التعويض مطفّي (delay_comp_per_day = 0) — محتاج قرار محمد'; return out; }
  const chargeable = Math.max(0, late - grace);
  out.chargeable_days = chargeable;
  if (chargeable === 0) { out.reason = late === 0 ? 'التسليم في الميعاد' : ('التأخير ' + late + ' يوم داخل المهلة ' + grace + ' يوم'); return out; }
  let amount = r2(chargeable * rate);
  if (cap > 0 && amount > cap) { amount = cap; out.reason = 'التعويض اتقفل بالسقف ' + cap; }
  out.amount = amount;
  if (!out.reason) out.reason = chargeable + ' يوم بعد المهلة × ' + rate;
  return out;
}

module.exports = { compute, daysLate };
