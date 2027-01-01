'use strict';
// ============================================================================
// calcest.js — حاسبة العميل (بند 2652 CLIENT-CALCULATOR)
//
// بتدي: المسافة · الوقت التقديري · **مدى سعري تقديري** — وبس.
// قيود محمد (٢٨ ديسمبر): مدى تقديري، وفوقه بالحرف «تقديري — السعر النهائي بعد مراجعة ديزل».
// مفيش تفصيل تكلفة · مفيش هامش · مفيش معادلة ظاهرة للعميل.
//
// **مفيش معادلة جديدة:** المدى من التعريفة المرجعية (`reftariff`) والانتشار من إعداداتها
// (`reftariff_spread`). المسافة من نفس مصدر التسعير (`geo.roadKm`). الوقت بنفس متوسط
// السرعة المستخدم في حساب الوصول (`track.js` — ٥٠ كم/س). لو الوجهة مش مغطاة بالتعريفة،
// مفيش رقم مخترع: بيرجع مسافة ووقت ومدى `null` والنص الرسمي.
// ============================================================================
const NOTE = 'تقديري — السعر النهائي بعد مراجعة ديزل';
const AVG_KMH = 50;   // نفس متوسط السرعة في حساب الوصول (track.js)

function estimate(input, deps) {
  const x = input || {};
  const from = String(x.from || '').trim();
  const to = String(x.to || '').trim();
  const out = { ok: true, from: from, to: to, distance_km: null, hours: null, range: null, indicative: null, note: NOTE, covered: false };
  if (from.length < 2 || to.length < 2) {
    return { ok: false, code: 'NEED_FROM_TO', message: 'اكتب نقطة البداية والوجهة.', from: from, to: to, distance_km: null, hours: null, range: null, note: NOTE, covered: false };
  }
  // التعريفة المرجعية — نفس المصدر اللي التسعير بيقرا منه
  try {
    const RT = (deps && deps.reftariff) || require('./reftariff');
    // التعريفة المرجعية معمولة لتكوين واحد (فرش ٣٠ طن). لو العميل طلب حمولة تانية، منستخدمهاش
    // ومنخترعش رقم — بنرجّع مسافة ووقت ومدى null.
    const _tons = (x.tons == null || String(x.tons).trim() === '') ? (RT.TONS || 30) : +x.tons;
    const _truck = String(x.truck || '').trim() || RT.TRUCK;
    const hit = (RT.forEstimate && (_tons === (RT.TONS || 30)))
      ? RT.forEstimate({ from_place: from, to_place: to, truck_type: _truck, tons: _tons }) : null;
    if (hit && hit.price != null) {
      const ind = RT.indicative(hit.price);
      out.covered = true;
      out.distance_km = hit.km != null ? Number(hit.km) : null;
      out.range = { low: ind.indicative_min, high: ind.indicative_max, currency: 'جنيه' };
      out.basis = 'تعريفة مرجعية — عربية فرش ٣٠ طن';
      out.indicative = ind.price;
    }
  } catch (e) { /* التعريفة مش متاحة — منكمل بالمسافة بس، ومفيش رقم مخترع */ }
  if (out.distance_km == null) {
    try {
      const G = (deps && deps.geo) || require('./geo');
      const p = (deps && deps.places) ? deps.places(from, to) : null;
      if (p && G.roadKm) {
        const r = G.roadKm(p[0], p[1], p[2], p[3]);
        if (r && r.km) out.distance_km = Number(r.km);
      }
    } catch (e) { }
  }
  if (out.distance_km != null) out.hours = Math.max(1, Math.round((out.distance_km / AVG_KMH) * 10) / 10);
  // الشكل اللي بيروح للعميل: الحقول دي بس
  return {
    ok: out.ok, from: out.from, to: out.to, distance_km: out.distance_km, hours: out.hours,
    range: out.range, note: NOTE, covered: out.covered, ...(out.basis ? { basis: out.basis } : {}),
    ...(out.ok ? {} : { code: out.code, message: out.note }),
  };
}

module.exports = { estimate, NOTE, AVG_KMH };
