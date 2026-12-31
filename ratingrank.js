'use strict';
// ============================================================================
// ratingrank.js — DEF-196 / MATCH-BY-RATING (قرار محمد ٣١ ديسمبر ٢٠٢٦ عبر main):
//   «التقييم عامل ترتيب بس — الأعلى يظهر الأول، ومفيش استبعاد تحت حد.»
//
// يعني: التقييم **مابيشيلش حد** من القايمة ومابيمنعش حد من الشغل — بيرتّب بس.
// اللي مالوش تقييم (سجل جديد) بيتحط آخر القايمة بنفس ترتيبه الأصلي، مش بيتشال ولا بيتحسب صفر.
// ============================================================================
const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;

// بيرجّع نسخة مرتّبة: تقييم أعلى الأول · اللي مالوش تقييم آخر · والترتيب الأصلي بيفضل بين المتساويين
function rank(list, scoreOf) {
  const arr = Array.isArray(list) ? list.slice() : [];
  const score = (x) => { const v = scoreOf ? scoreOf(x) : (x && x.rating); const n = Number(v); return v == null || v === '' || !isFinite(n) ? null : n; };
  return arr
    .map((x, i) => ({ x, i, s: score(x) }))
    .sort((a, b) => (a.s == null ? 1 : 0) - (b.s == null ? 1 : 0) || (b.s || 0) - (a.s || 0) || a.i - b.i)
    .map((o) => o.x);
}

// بيضيف التقييم على الصف للعرض (من غير ما يغيّر أي فلتر)
function annotate(row, score, label) {
  if (!row) return row;
  row.rating = score == null || score === '' || !isFinite(Number(score)) ? null : r1(score);
  row.rating_label = String(label || '');
  return row;
}

module.exports = { rank, annotate, r1 };
