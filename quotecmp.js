'use strict';
// quotecmp.js — UJ-DEP-11: مقارنة عروض الموردين على الطلب (الأقل · الأعلى · المتوسط).
// ملف نقي: مفيش قاعدة بيانات ولا سيرفر — عشان الحساب يتست لوحده ويتستخدم من مكان واحد.
// المدخل: مصفوفة أرقام سعر الشاحنة (per_truck). المخرج: أقل/أعلى/متوسط/وسيط/عدد/فرق النسبة عن الأقل.
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

function compare(values) {
  const a = (Array.isArray(values) ? values : []).map(Number).filter((v) => Number.isFinite(v) && v > 0);
  if (!a.length) return { n: 0, lowest: null, highest: null, average: null, median: null, spread: null, spread_pct: null };
  const sorted = a.slice().sort((x, y) => x - y);
  const lowest = r2(sorted[0]), highest = r2(sorted[sorted.length - 1]);
  const average = r2(a.reduce((s, x) => s + x, 0) / a.length);
  const mid = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : r2((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);
  return { n: a.length, lowest, highest, average, median: r2(mid), spread: r2(highest - lowest), spread_pct: lowest > 0 ? r2((highest / lowest - 1) * 100) : null };
}

module.exports = { compare };
