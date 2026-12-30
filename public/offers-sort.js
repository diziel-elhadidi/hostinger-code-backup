'use strict';
/* ============================================================================
   offers-sort.js (UI-144) — ترتيب العروض الواردة في بوابة العميل.
   ----------------------------------------------------------------------------
   ترتيب بس: مفيش أي حساب أسعار ولا تعديل على القيم. العرض اللي العميل اختاره
   بيفضل فوق مهما كان الترتيب (عشان ما يضيعش وهو بيقارن).
   ============================================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzSortOffers = api.sortOffers;
})(typeof window !== 'undefined' ? window : null, function () {
  const KEYS = ['price_asc', 'price_desc', 'available', 'ontime', 'none'];
  const num = (v) => (v == null || v === '' || isNaN(+v) ? null : +v);

  function sortOffers(list, key) {
    const arr = Array.isArray(list) ? list.slice() : [];
    const k = KEYS.indexOf(String(key || '')) >= 0 ? String(key) : 'none';
    if (k === 'none') return arr;
    arr.sort((a, b) => {
      // المختار فوق دايمًا
      if (!!a.accepted !== !!b.accepted) return a.accepted ? -1 : 1;
      if (k === 'price_asc' || k === 'price_desc') {
        const d = k === 'price_asc' ? 1 : -1;
        const x = num(a.price), y = num(b.price);
        if (x == null && y == null) return 0;
        if (x == null) return 1;          // اللي مالهوش سعر آخر واحد
        if (y == null) return -1;
        return (x - y) * d;
      }
      if (k === 'available') {
        const x = String(a.available_date || '9999-99-99'), y = String(b.available_date || '9999-99-99');
        return x.localeCompare(y);        // اللي مالوش تاريخ آخر واحد
      }
      if (k === 'ontime') {
        const x = num(a.on_time), y = num(b.on_time);
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return y - x;                     // أعلى التزام أول
      }
      return 0;
    });
    return arr;
  }

  return { sortOffers, KEYS };
});
