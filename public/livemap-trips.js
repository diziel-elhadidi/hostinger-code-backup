// ============================================================================
// livemap-trips.js — خطوط خريطة الموقع، من البيانات الحقيقية بس.
//
// UI-324 (١ يناير ٢٠٢٧ — أمر main): كان في public/app.js مصفوفة TRIPS فيها خطوط
// ثابتة (منها دولية: بنغازي · الخرطوم · جدة · تبوك) بتتحط على الخريطة كأنها رحلات
// شغالة، وبديل (fallback) بيستخدمها لما الخطوط الحقيقية تقل عن ٣. وكمان الشريط
// الجانبي كان بيكتب «اتسلّمت · إثبات التسليم اترفع» عن كل لفة شاحنة — ادعاء تسليم
// من غير أي بيانات.
//
// القاعدة هنا: الخطوط بتيجي من /api/public/stats بس (st.routes). مفيش خط مخترع،
// ومفيش بديل. الرد فاضي ⇒ صفر خطوط (خريطة فاضية أهون من ادعاء).
// الصفر في cnt معناه «مفيش رحلات متسجلة على الخط» — والواجهة مابتكتبش أي نص تسليم.
// ============================================================================
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.LIVEMAPTRIPS = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const norm = (s) => String(s == null ? '' : s).replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();

  // st: رد /api/public/stats ({ routes: [{ a, b, c }] })
  // cities: كائن المدن (الاسم ⇒ إحداثيات) — الخط بيترسم بس لو الطرفين معروفين.
  // kmFn: دالة المسافة (اختيارية) — بتحدد مدة الحركة على الخريطة، مش سعر.
  function realTrips(st, cities, kmFn) {
    const keys = Object.keys(cities || {});
    if (!keys.length) return [];
    const find = (s) => keys.find((k) => norm(s).includes(norm(k)));
    const out = [];
    for (const r of (st && st.routes) || []) {
      const a = find(r && r.a), b = find(r && r.b);
      if (!a || !b || a === b) continue;
      if (out.some((x) => x[0] === a && x[1] === b)) continue;
      const km = typeof kmFn === 'function' ? +kmFn(a, b) || 0 : 0;
      const dur = 6000 + Math.min(4000, km * 6);       // مدة الحركة بالمللي ثانية — مش سعر
      const cnt = Math.max(0, Math.trunc(+((r && r.c) || 0)));   // عدد رحلات الخط من البيانات
      out.push([a, b, dur, cnt]);
      if (out.length >= 6) break;
    }
    return out;
  }

  return { realTrips, norm };
});
