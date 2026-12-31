'use strict';
// opshours.js — TRIP-HOURS-EMPTY-ON-EDIT (٣١ ديسمبر ٢٠٢٦، قرار main)
//   «مدة الرحلة (ساعة)» كانت تقدر تفضل فاضية ⇒ calc_price = كم × ٠ × … = ٠ ويتعرض كأنه سعر.
//   القرار: ساعات > ٠ إجبارية لأي نقلة مسافتها > ٠ (البوابة على مسار الحفظ نفسه، مش الشاشة).
//   ولو الحقل فاضي وموجود وقت تحميل/تفريغ فعلي ⇒ بنعبّيه منه قبل الرفض.
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

function hoursFromMarks(o) {
  let m = null;
  try { m = o && o.dwell_json ? (typeof o.dwell_json === 'string' ? JSON.parse(o.dwell_json) : o.dwell_json) : null; } catch (e) { m = null; }
  const marks = (m && m.marks) || {};
  const a = marks.load_arrived && marks.load_arrived.at ? Date.parse(marks.load_arrived.at) : null;
  const b = marks.unload_done && marks.unload_done.at ? Date.parse(marks.unload_done.at) : (marks.load_done && marks.load_done.at ? Date.parse(marks.load_done.at) : null);
  if (!a || !b || !(b > a)) return null;
  return r2((b - a) / 3600000);
}

// بيرجّع { hours } أو يرمي 400 بسبب واضح
function enforce(full, existing) {
  const o = Object.assign({}, existing || {}, full || {});
  const km = +o.distance_km || 0;
  let hh = +o.trip_hours || 0;
  if (km > 0 && !(hh > 0)) {
    const auto = hoursFromMarks(o);
    if (auto && auto > 0) return { hours: auto, auto: true };
    const e = new Error('ساعات الرحلة لازم تكون أكبر من صفر — المسافة ' + km + ' كم بدون ساعات بتخلّي سعر المعادلة صفر. اكتب الساعات الفعلية (أو سجّل وقت التحميل والتفريغ).');
    e.status = 400; e.code = 'TRIP_HOURS_REQUIRED';
    throw e;
  }
  return { hours: hh || null, auto: false };
}

module.exports = { enforce, hoursFromMarks };
