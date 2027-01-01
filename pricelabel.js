'use strict';
// UI-199 (قرار محمد ٢٥ ديسمبر): السعر المعروض على العميل نطاق من–إلى لو الصف فيه حد أدنى وأقصى،
// واللي مالوش سعر مابيعرضش رقم خالص — بيقول «السعر بيوصلك بعد المراجعة».
const ON_REQUEST = 'السعر بيوصلك بعد المراجعة';
function num(v) { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(/[^\d.-]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; }
function priceLabel(row, fmt, cur) {
  const r = row || {};
  const lo = num(r.price_min != null ? r.price_min : r.priceMin);
  const hi = num(r.price_max != null ? r.price_max : r.priceMax);
  const f = typeof fmt === 'function' ? fmt : (n) => String(n);
  const single = num(r.price);
  if (lo != null && hi != null) {
    const a = Math.min(lo, hi), b = Math.max(lo, hi);
    return a === b ? f(a, cur) : 'من ' + f(a, cur) + ' إلى ' + f(b, cur);
  }
  if (lo != null) return 'من ' + f(lo, cur);
  if (hi != null) return 'حتى ' + f(hi, cur);
  if (single != null) return f(single, cur);
  return ON_REQUEST;
}
module.exports = { priceLabel, ON_REQUEST };
