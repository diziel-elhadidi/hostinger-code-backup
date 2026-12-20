/* ديزل — أدوات واجهة موحدة على مستوى النظام
   ١) حقول التاريخ بتتعرض بصيغة عربية (يوم/شهر/سنة) بدل mm/dd/yyyy اللي بيتبع لغة المتصفح.
   ٢) الجداول العريضة بتفضل جوه الكارت: الأعمدة الثانوية بتختفي على الشاشات الضيقة
      وترجع على الواسعة، والأعمدة المهمة (أول ٣) بتفضل ظاهرة دايمًا. */
(function () {
  /* ===================== ١) حقول التاريخ ===================== */
  if (!window.__dzDateAr) {
    window.__dzDateAr = 1;

    function fmt(v) {
      if (!v) return 'يوم / شهر / سنة';
      var p = String(v).split('-');
      if (p.length !== 3) return v;
      return p[2] + '/' + p[1] + '/' + p[0];
    }

    function wrap(inp) {
      if (!inp || inp.dataset.dzAr === '1' || inp.type !== 'date') return;
      inp.dataset.dzAr = '1';
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'dz-date-btn';
      b.dir = 'ltr';
      inp.parentNode.insertBefore(b, inp);
      inp.classList.add('dz-date-native');

      function sync() {
        b.textContent = fmt(inp.value);
        b.classList.toggle('dz-date-has', !!inp.value);
        b.disabled = !!inp.disabled;
      }
      inp.addEventListener('input', sync);
      inp.addEventListener('change', sync);
      b.addEventListener('click', function () {
        try { if (inp.showPicker) inp.showPicker(); else { inp.focus(); inp.click(); } }
        catch (e) { try { inp.focus(); inp.click(); } catch (e2) {} }
      });
      inp.addEventListener('focus', function () { b.classList.add('dz-date-focus'); });
      inp.addEventListener('blur', function () { b.classList.remove('dz-date-focus'); });
      sync();
    }

    function scanDates(root) {
      if (!root || !root.querySelectorAll) return;
      root.querySelectorAll('input[type=date]').forEach(wrap);
      if (root.matches && root.matches('input[type=date]')) wrap(root);
    }

    if (document.readyState !== 'loading') scanDates(document);
    document.addEventListener('DOMContentLoaded', function () { scanDates(document); });
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) {
        var added = ms[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          if (added[j].nodeType === 1) scanDates(added[j]);
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  /* ===================== ٢) ملاءمة الجداول للكارت ===================== */
  if (window.__dzTableFit) return;
  window.__dzTableFit = 1;

  var KEEP = 3;        /* أقل عدد أعمدة يفضل ظاهر دايمًا */
  var MIN_COL = 118;   /* أقل عرض مقروء للعمود */

  function rowsOf(t){ return t.rows ? Array.prototype.slice.call(t.rows) : []; }

  /* بنعمل <colgroup> بنفس عدد الأعمدة، والأعمدة المخفية بنطويها بـ visibility:collapse
     (دي الطريقة اللي بتشيل العمود فعلاً من تخطيط الجدول الثابت). */
  function colsOf(t, n) {
    var cg = t.querySelector('colgroup');
    if (cg && cg.dataset.dz === '1') return cg;
    if (cg) return null;
    cg = document.createElement('colgroup');
    cg.dataset.dz = '1';
    for (var i = 0; i < n; i++) cg.appendChild(document.createElement('col'));
    t.insertBefore(cg, t.firstChild);
    return cg;
  }

  function show(t, rows, cg, count) {
    for (var r = 0; r < rows.length; r++) {
      var cells = rows[r].cells;
      for (var c = 0; c < cells.length; c++) cells[c].style.display = c < count ? '' : 'none';
    }
    if (cg) {
      var cols = cg.children;
      var w = (100 / count).toFixed(4) + '%';
      for (var k = 0; k < cols.length; k++) {
        if (k < count) { cols[k].style.visibility = ''; cols[k].style.width = w; }
        else { cols[k].style.visibility = 'collapse'; cols[k].style.width = '0'; }
      }
    }
  }

  function fit(t) {
    if (!t || !t.rows || !t.rows.length) return;
    var rows = rowsOf(t);
    var head = rows[0];
    var n = head.cells.length;
    if (n < 3) return;
    var wrap = t.closest('.tbl') || t.closest('.tblwrap') || t.parentElement;
    if (!wrap) return;
    var avail = wrap.clientWidth;
    if (!avail || avail < 240) return;

    var cols = Math.floor(avail / MIN_COL);
    if (cols < KEEP) cols = KEEP;
    if (cols > n) cols = n;
    var cg = colsOf(t, n);
    if (cg) t.style.width = '100%';
    show(t, rows, cg, cols);
    t.dataset.dzCols = String(cols);

    /* عنوان العمود كامل في tooltip، عشان لو اتفقسم على سطرين يفضل مقروء بالكامل */
    for (var h = 0; h < head.cells.length; h++) {
      var th = head.cells[h];
      if (th.title) continue;
      var txt = (th.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt.length > 10) th.title = txt;
    }
  }

  function all() {
    var ts = document.querySelectorAll('#main .tbl table, #main table.tbl, #main .tblwrap table');
    for (var i = 0; i < ts.length; i++) fit(ts[i]);
  }

  var timer = null;
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { timer = null; all(); }, 120);
  }

  if (document.readyState !== 'loading') all();
  document.addEventListener('DOMContentLoaded', all);
  window.addEventListener('resize', schedule);
  window.addEventListener('hashchange', schedule);
  document.addEventListener('click', function () { setTimeout(schedule, 250); }, true);

  new MutationObserver(function (ms) {
    for (var i = 0; i < ms.length; i++) {
      if (ms[i].target && ms[i].target.closest && ms[i].target.closest('#main')) { schedule(); return; }
    }
    schedule();
  }).observe(document.body || document.documentElement, { childList: true, subtree: true });
})();
