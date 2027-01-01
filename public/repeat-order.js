'use strict';
/* ============================================================================
   repeat-order.js (UI-144) — «تكرار الطلب» في بوابة العميل.
   ----------------------------------------------------------------------------
   بيبني مسودة طلب جديد من طلب قديم بنفس الشكل اللي فورم الطلب بيرجّعه لنفسه
   لما العميل يرجع من خطوة لخطوة (PORTAL.reqDraft) — فمفيش منطق جديد في الفورم
   ومفيش حساب أسعار هنا: كل الأرقام بتتبعت للسيرفر زي ما هي.
   ============================================================================ */
(function (root) {
  const s = (v) => (v == null ? '' : String(v).trim());
  const num = (v) => (v == null || v === '' || isNaN(+v) ? '' : String(+v));

  function point(lat, lng, name, desc) {
    if (lat == null || lng == null || isNaN(+lat) || isNaN(+lng)) return null;
    return { lat: +lat, lng: +lng, name: s(name), desc: s(desc) };
  }

  function splitWhen(v) {
    const t = s(v);
    if (!t) return { date: '', time: '' };
    const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(t);
    return m ? { date: m[1], time: m[2] || '' } : { date: '', time: '' };
  }

  function draftFromRequest(r) {
    if (!r || !r.code) return null;
    const when = splitWhen(r.pickup_at);
    const codes = Array.isArray(r.cargo_codes) ? r.cargo_codes.filter(Boolean).map(String) : [];
    return {
      code: null,                      // مسودة جديدة — مش الطلب القديم
      status: null,
      step: 1,
      cargo: codes,
      mode: s(r.pickup_mode),
      pdate: when.date,
      ptime: when.time,
      tons: num(r.tons),
      trucks: num(r.trucks_needed) || '1',
      maxLoad: num(r.max_load),
      pts: {
        from: point(r.from_lat, r.from_lng, r.from_place_name || r.from_name || r.from_place, r.from_desc),
        to: point(r.to_lat, r.to_lng, r.to_place_name || r.to_name || r.to_place, r.to_desc),
      },
      special: s(r.special_terms),
      w: {
        from_place: s(r.from_place_name || r.from_name || r.from_place),
        to_place: s(r.to_place_name || r.to_name || r.to_place),
        truck_type: s(r.truck_type),
        trip_type: s(r.trip_type),
        cargo: s(r.cargo),
      },
      tf: {},                          // حقول نوع الشاحنة: تفضل زي ما هي لو الفورم عنده نفس المفاتيح
      repeat_of: s(r.code),            // مرجع الطلب الأصلي — للعرض بس، مش بيتبعت للسيرفر
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { draftFromRequest };
  if (root) root.dzRepeatDraft = draftFromRequest;
})(typeof window !== 'undefined' ? window : null);
