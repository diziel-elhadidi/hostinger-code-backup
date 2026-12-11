/* ============================================================================
   tech-table.js — v1 (2026-12-08)
   ----------------------------------------------------------------------------
   بيضيف كلاس حالة لكل شارة جوه جداول /staff/ (dz-st-good / dz-st-warn /
   dz-st-bad / dz-st-info / dz-st-neutral) عشان الـCSS يربطها بتوكنز الحالة
   ويبقى كل حالة بلونها في اللايت والدارك.

   المصدر: لون خلفية الشارة نفسه (inline أو من الـCSS) — بنستخرجه بـ
   getComputedStyle فبيتحوّل rgb دايمًا، وبنصنّف الدرجة اللونية:
     أخضر → good، برتقالي/أصفر → warn، أزرق/سماوي → info، أحمر/قرمزي → bad،
     رمادي أو بدون تشبّع → neutral.
   ============================================================================ */
(function () {
  'use strict';
  var RX = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i;

  function stateOf(css) {
    var m = RX.exec(css || '');
    if (!m) return 'dz-st-neutral';
    var a = m[4] === undefined ? 1 : parseFloat(m[4]);
    if (a < 0.4) return 'dz-st-neutral';           /* شفاف: بنعامله محايد */
    var r = +m[1] / 255, g = +m[2] / 255, b = +m[3] / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (d < 0.09) return 'dz-st-neutral';          /* رمادي */
    var h;
    if (mx === r) h = 60 * (((g - b) / d) % 6);
    else if (mx === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
    if (h >= 60 && h < 175) return 'dz-st-good';
    if (h >= 20 && h < 60) return 'dz-st-warn';
    if (h >= 175 && h < 265) return 'dz-st-info';
    return 'dz-st-bad';
  }

  function scan() {
    var list = document.querySelectorAll('.tbl .badge, .tf-tbl .badge, .mcards .badge');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.getAttribute('data-dz-st')) continue;
      var st = 'dz-st-neutral';
      try { st = stateOf(getComputedStyle(el).backgroundColor); } catch (e) {}
      el.classList.add(st);
      el.setAttribute('data-dz-st', '1');
    }
  }

  var t = null;
  function later() { if (t) clearTimeout(t); t = setTimeout(scan, 120); }

  try {
    new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
  window.addEventListener('hashchange', later);
  window.addEventListener('resize', later);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', later);
  else later();
  setTimeout(scan, 400);
  setTimeout(scan, 1500);
})();

/* ============================================================================
   v3 — أعمدة مثبتة: كود السجل (أول عمود) + عمود الحالة (تاني عمود).
   - عمود الحالة بينتقل جنب الكود عشان يبقى مفيش عمود بيتغطى.
   - عرض عمود الكود بيتقاس تاني بعد ما الخطوط والشارات تترسم (rAF + timeout +
     ResizeObserver) عشان الـoffset ميطلعش غلط ويقص عمود الحالة.
   - جداول الكشوف .tbl.stmt مستثناة (تصميمها مختلف ومقصود).
   ============================================================================ */
(function () {
  'use strict';

  function badgeCol(rows) {
    var lim = Math.min(rows.length, 4), r, i, cs;
    for (r = 0; r < lim; r++) {
      cs = rows[r].children;
      for (i = 1; i < cs.length; i++) {
        if (cs[i].querySelector('.badge')) return i;
      }
    }
    return -1;
  }

  function moveTo(cells, from, to) {
    if (!cells || from <= to || from >= cells.length) return;
    var cell = cells[from], ref = cells[to];
    if (!cell || !ref || cell.parentNode !== ref.parentNode) return;
    cell.parentNode.insertBefore(cell, ref);
  }

  function measure(tbl) {
    var rows = tbl.querySelectorAll('tbody tr');
    if (!rows.length) return;
    var code = rows[0].children[0];
    if (!code) return;
    var w = Math.round(code.getBoundingClientRect().width);
    if (w <= 40) return;
    var st = rows[0].children[1];
    if (st && st.classList.contains('dz-pin-status')) {
      try {
        var cs = getComputedStyle(st);
        var pad = (parseFloat(cs.paddingInlineStart) || 0) + (parseFloat(cs.borderInlineStartWidth) || 0);
        if (pad > 0 && pad < 40) w = w - Math.round(pad);
      } catch (e) {}
    }
    tbl.style.setProperty('--dz-pin-code-w', w + 'px');
  }

  function watch(tbl) {
    if (tbl.__dzRO) return;
    var code = tbl.querySelector('tbody tr td.dz-pin-code');
    if (!code || !window.ResizeObserver) return;
    try {
      tbl.__dzRO = new ResizeObserver(function () { measure(tbl); });
      tbl.__dzRO.observe(code);
    } catch (e) {}
  }

  function pinTable(tbl) {
    var rows = tbl.querySelectorAll('tbody tr');
    if (!rows.length) return;
    var first = rows[0];
    if (first.children.length < 3) return;

    var si = badgeCol(rows);
    if (si > 1) {
      var hs = tbl.querySelectorAll('thead tr'), i;
      for (i = 0; i < hs.length; i++) moveTo(hs[i].children, si, 1);
      for (i = 0; i < rows.length; i++) moveTo(rows[i].children, si, 1);
      si = 1;
    }

    var heads = tbl.querySelectorAll('thead tr'), k, r2, cells;
    for (k = 0; k < heads.length; k++) {
      cells = heads[k].children;
      if (cells[0]) cells[0].classList.add('dz-pin-code');
      if (si === 1 && cells[1]) cells[1].classList.add('dz-pin-status');
    }
    for (r2 = 0; r2 < rows.length; r2++) {
      cells = rows[r2].children;
      if (cells[0]) cells[0].classList.add('dz-pin-code');
      if (si === 1 && cells[1]) cells[1].classList.add('dz-pin-status');
    }

    measure(tbl);
    watch(tbl);
    if (window.requestAnimationFrame) requestAnimationFrame(function () { measure(tbl); });
    setTimeout(function () { measure(tbl); }, 250);
    setTimeout(function () { measure(tbl); }, 900);
  }

  function scan() {
    var t = document.querySelectorAll('.tbl:not(.stmt) table'), i;
    for (i = 0; i < t.length; i++) { try { pinTable(t[i]); } catch (e) {} }
  }

  var tm = null;
  function later() { if (tm) clearTimeout(tm); tm = setTimeout(scan, 150); }
  try { new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
  window.addEventListener('hashchange', later);
  window.addEventListener('resize', later);
  if (document.fonts && document.fonts.ready) { document.fonts.ready.then(function () { later(); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', later);
  else later();
  setTimeout(scan, 500);
  setTimeout(scan, 1600);
})();
