'use strict';
// ============================================================================
// public/splitwarn-ui.js — SPLIT-WARNINGS-UI (٢٨ ديسمبر ٢٠٢٦)
// التحذيرات اللي بترجع في رد `GET /api/trip-split/:code` (warnings[]) كانت بتتحسب وتتسجل
// ومحدش بيشوفها. الملف ده طبقة عرض **بس** — مفيش منطق أعمال، ومفيش منع:
//   · كل عنصر: { code, message, message_en, price, min_pct, min_amount, dizel_take, shortfall, by }
//   · النص العربي والإنجليزي من نفس العنصر (CATALOG-PAIR-SAME-COMMIT).
//   · المصفوفة ممكن تكون فاضية أو فيها أكتر من عنصر — الاتنين مدعومين.
// الملف بيشتغل في المتصفح (window.dzSplitWarn) وفي نود (module.exports) عشان التيست يختبره هو نفسه.
// ============================================================================
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzSplitWarn = api;
})(typeof window !== 'undefined' ? window : null, function () {
  // لون وحدّة حسب الكود — التحذير معلومة، مش بوابة
  const STYLE = {
    DIESEL_BELOW_MIN: { bg: '#FDECEA', bd: '#E74C3C', fg: '#7B241C', icon: '⚠' },
    BELOW_SUPPLIER: { bg: '#FFF4E5', bd: '#E67E22', fg: '#7E4A00', icon: '⚠' },
    // ٣١ ديسمبر ٢٠٢٦: مسار احتياطي (مفيش سعر مورد) — معلومة، مش خطر
    FALLBACK_NO_SUPPLIER: { bg: '#EAF2FB', bd: '#2E6DA4', fg: '#1B3E63', icon: 'ⓘ' },
    _default: { bg: '#FFF8E1', bd: '#C8861A', fg: '#6B4A00', icon: '⚠' },
  };
  const styleOf = (code) => STYLE[String(code || '')] || STYLE._default;
  const num = (v) => (v == null || v === '' || isNaN(+v)) ? null : +v;
  const fmt = (v) => (v == null ? '' : (+v).toLocaleString('en-US', { maximumFractionDigits: 2 }));

  // عنصر واحد → نموذج عرض نقي (بيتختبر لوحده)
  function item(w) {
    if (!w || !w.code) return null;
    const st = styleOf(w.code);
    const ar = String(w.message || '').trim();
    const en = String(w.message_en || '').trim();
    const details = [];
    if (num(w.min_amount) != null) details.push('الحد الأدنى: ' + fmt(w.min_amount));
    if (num(w.dizel_take) != null) details.push('نصيب ديزل: ' + fmt(w.dizel_take));
    if (num(w.shortfall) != null) details.push('النقص: ' + fmt(w.shortfall));
    if (num(w.min_pct) != null) details.push('النسبة الدنيا: ' + fmt(w.min_pct) + '%');
    return {
      code: w.code,
      icon: st.icon,
      bg: st.bg, border: st.bd, color: st.fg,
      ar: ar, en: en,
      text: ar && en ? (ar + ' · ' + en) : (ar || en),
      details: details.join(' · '),
      blocking: false,          // قاعدة ثابتة: التحذير مايمنعش الاتفاق
    };
  }

  // المصفوفة كلها → عناصر عرض (مفيش عنصر = مصفوفة فاضية = مفيش حاجة تتعرض)
  function render(warnings) {
    const list = Array.isArray(warnings) ? warnings : [];
    return list.map(item).filter(Boolean);
  }
  const has = (warnings) => render(warnings).length > 0;
  const codes = (warnings) => render(warnings).map((x) => x.code);

  // عنصر DOM واحد (بينده من app.js بـh)
  function node(h, x) {
    if (!h || !x) return null;
    return h('div', { class: 'split-warn', 'data-code': x.code, role: 'status', style: 'background:' + x.bg + ';border:1px solid ' + x.border + ';color:' + x.color + ';border-radius:8px;padding:8px 10px;margin:0 0 6px;font-size:13px;line-height:1.7' },
      h('b', { style: 'font-weight:700' }, x.icon + ' ' + x.text),
      x.details ? h('div', { style: 'opacity:.85;margin-top:2px;font-size:12px' }, x.details) : null);
  }
  // الكتلة كلها (null لما مفيش تحذيرات — الشاشة ماتعرضش حاجة أصلًا)
  function block(h, warnings) {
    const rows = render(warnings);
    if (!rows.length) return null;
    return h('div', { class: 'split-warns', style: 'margin:0 0 8px' }, rows.map((x) => node(h, x)).filter(Boolean));
  }

  return { STYLE, styleOf, item, render, has, codes, node, block };
});
