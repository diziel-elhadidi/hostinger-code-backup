/* pricelabel.js — UI-199 (قرار محمد ٢٥ ديسمبر ٢٠٢٦): السعر المعروض على العميل نطاق من–إلى لو الصف
   فيه حد أدنى وأقصى، واللي مالوش سعر مابيعرضش رقم خالص — بيقول «السعر بيوصلك بعد المراجعة».
   الملف ده هو **النسخة الوحيدة** من القاعدة: بيشتغل في المتصفح (window.DZPriceLabel) وفي نود
   (module.exports) — عشان الشاشة والسيرفر والتيستات كلهم يعدّوا على نفس الكود. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DZPriceLabel = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var ON_REQUEST = 'السعر بيوصلك بعد المراجعة';
  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(String(v).replace(/[^\d.-]/g, ''));
    return isFinite(n) && n > 0 ? n : null;
  }
  // tr: دالة الترجمة (trf في app.js). من غيرها بيرجّع العربي زي ما هو — فالتيستات والسيرفر
  // مش محتاجين قاموس، والشاشة الإنجليزية بتاخد نفس النص مترجم.
  function priceLabel(row, fmt, cur, tr) {
    var r = row || {};
    var f = typeof fmt === 'function' ? fmt : function (n) { return String(n); };
    var T = typeof tr === 'function' ? tr : function (tpl, vars) {
      return String(tpl).replace(/\{(\w+)\}/g, function (m, k) { return vars && vars[k] != null ? String(vars[k]) : m; });
    };
    var lo = num(r.price_min != null ? r.price_min : r.priceMin);
    var hi = num(r.price_max != null ? r.price_max : r.priceMax);
    var single = num(r.price);
    if (lo !== null && hi !== null) {
      var a = Math.min(lo, hi), b = Math.max(lo, hi);
      if (a === b) return f(a, cur);
      return T('من {v1} إلى {v2}', { v1: f(a, cur), v2: f(b, cur) });
    }
    if (lo !== null) return T('من {v1}', { v1: f(lo, cur) });
    if (hi !== null) return T('حتى {v1}', { v1: f(hi, cur) });
    if (single !== null) return f(single, cur);
    return T(ON_REQUEST, {});
  }
  return { priceLabel: priceLabel, ON_REQUEST: ON_REQUEST };
});
