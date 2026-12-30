'use strict';
/* ============================================================================
   order-stops.js (UI-144) — نقاط متعددة على طلب النقل (تحميل/تسليم إضافية).
   ----------------------------------------------------------------------------
   منطق القايمة بس: إضافة/شيل/ترتيب/تحقّق/تحويل للجسم اللي السيرفر بياخده.
   السيرفر عنده نفس الحدود (أقصى ١٢ نقطة، كل نقطة كائن فيه type و place) —
   الوحدة دي بتطابقها قبل الإرسال عشان العميل يشوف الخطأ بدري.
   ============================================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzOrderStops = api;
})(typeof window !== 'undefined' ? window : null, function () {
  const MAX = 12;
  const TYPES = { load: 'تحميل', unload: 'تسليم' };
  const s = (v) => (v == null ? '' : String(v).trim());

  function normalizeStop(st) {
    const o = st || {};
    const type = s(o.type).toLowerCase() === 'unload' ? 'unload' : 'load';
    const out = { type, place: s(o.place).slice(0, 160) };
    const lat = o.lat == null || o.lat === '' ? null : +o.lat;
    const lng = o.lng == null || o.lng === '' ? null : +o.lng;
    if (lat != null && !isNaN(lat) && lng != null && !isNaN(lng)) { out.lat = lat; out.lng = lng; }
    const desc = s(o.desc); if (desc) out.desc = desc.slice(0, 200);
    return out;
  }

  function validate(list) {
    const arr = Array.isArray(list) ? list : [];
    const errors = [];
    if (arr.length > MAX) errors.push('أقصى عدد نقاط في الرحلة ' + MAX + ' وانت حاطط ' + arr.length + '.');
    arr.forEach((raw, i) => {
      const st = normalizeStop(raw);
      if (!st.place) errors.push('النقطة رقم ' + (i + 1) + ' من غير مكان.');
    });
    return { ok: errors.length === 0, errors };
  }

  function add(list, stop) {
    const arr = (Array.isArray(list) ? list : []).slice();
    if (arr.length >= MAX) return { ok: false, list: arr, error: 'أقصى عدد نقاط في الرحلة ' + MAX + '.' };
    const st = normalizeStop(stop);
    if (!st.place) return { ok: false, list: arr, error: 'اكتب مكان النقطة الأول.' };
    arr.push(st);
    return { ok: true, list: arr, error: null };
  }

  function remove(list, index) {
    const arr = (Array.isArray(list) ? list : []).slice();
    const i = +index;
    if (!(i >= 0 && i < arr.length)) return { ok: false, list: arr, error: 'النقطة غير موجودة.' };
    arr.splice(i, 1);
    return { ok: true, list: arr, error: null };
  }

  function toPayload(list) {
    const arr = (Array.isArray(list) ? list : []).map(normalizeStop).filter((x) => x.place);
    return arr.length ? JSON.stringify(arr) : null;
  }

  return { MAX, TYPES, normalizeStop, validate, add, remove, toPayload };
});
