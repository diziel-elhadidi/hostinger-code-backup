/* dash-app.js — UJ-DASHAPP: منطق شاشة «سجل البنود» (/dashboard).
   الملف ده كان ناقص: private/dash.html بيحمّله من /dash-app.js ومفيش ملف ولا راوت — الصفحة كانت هيكل فاضي.
   كل البيانات من راوتات موجودة: GET /api/dashboard/summary · GET /api/dashboard/items · GET /api/dashboard/item/:code
   مفيش أي راوت جديد ومفيش أي كتابة من الشاشة (قراءة بس). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var ST = { q: '', status: '', section: '', offset: 0, limit: 200 };
  var TOTAL = 0, ROWS = [];

  function api(path) {
    return fetch('/api/' + path, { credentials: 'same-origin', headers: { 'X-Requested-With': 'app', 'X-App-Area': 'dash' } })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.error) || 'تعذر التحميل'); return j; }); });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(n) { return (Number(n) || 0).toLocaleString('en-US'); }
  function toast(t) { var el = $('toast'); if (!el) return; el.textContent = t; el.style.display = 'block'; setTimeout(function () { el.style.display = 'none'; }, 2600); }

  function kpis(s) {
    var t = (s && s.totals) || {};
    var box = $('kpis'); if (!box) return;
    box.innerHTML = [
      ['البنود', num(t.items)],
      ['موصولة', num(t.with_link)],
      ['بلا رابط', num(t.no_link), (t.no_link ? 'warn' : '')]
    ].map(function (x) { return '<div class="kpi ' + (x[2] || '') + '">' + esc(x[0]) + '<b>' + x[1] + '</b></div>'; }).join('');
    if ($('sub')) $('sub').textContent = 'كل بند وحالته ورابطه — قراءة فقط، من نفس أرقام النظام';
  }

  function statusChips(s) {
    var chips = $('chips');
    if (!chips) return;
    var list = ((s && s.by_status) || []).map(function (x) { return x.status; });
    if (!list.length) { chips.innerHTML = ''; return; }
    chips.innerHTML = ['', ...list].map(function (v) {
      return '<button class="chip' + (ST.status === v ? ' on' : '') + '" data-st="' + esc(v) + '">' + (v ? esc(v) : 'الكل') + '</button>';
    }).join('');
    [].forEach.call(chips.querySelectorAll('[data-st]'), function (b) {
      b.addEventListener('click', function () { ST.status = b.getAttribute('data-st') || ''; ST.offset = 0; load(); });
    });
  }

  function sections(s) {
    var sel = $('f-section');
    if (!sel) return;
    var cur = ST.section;
    sel.innerHTML = '<option value="">كل الأقسام</option>' + ((s && s.sections) || []).map(function (x) {
      return '<option value="' + esc(x.section) + '">' + esc(x.section) + ' (' + num(x.total) + ')</option>';
    }).join('');
    sel.value = cur || '';
  }

  function draw(d) {
    TOTAL = Number(d.total) || 0; ROWS = d.rows || [];
    var tb = $('body'); if (!tb) return;
    if (!ROWS.length) {
      tb.innerHTML = '<tr><td colspan="5" style="color:#64748b">مفيش بنود مطابقة للفلتر ده.</td></tr>';
      return;
    }
    tb.innerHTML = ROWS.map(function (r) {
      return '<tr data-code="' + esc(r.code) + '" style="cursor:pointer">' +
        '<td class="c">' + esc(r.code) + '</td>' +
        '<td>' + esc(r.title) + (r.section ? '<div style="color:#64748b;font-size:11px">' + esc(r.section) + '</div>' : '') + '</td>' +
        '<td><span class="st">' + esc(r.status || '—') + '</span></td>' +
        '<td>' + esc(r.owner || '—') + '</td>' +
        '<td>' + (r.has_link ? '<a href="' + esc(r.link || '#') + '" target="_blank" rel="noopener">افتح</a>' : '<span style="color:#b45309">بلا رابط</span>') + '</td>' +
        '</tr>';
    }).join('');
    [].forEach.call(tb.querySelectorAll('tr[data-code]'), function (tr) {
      tr.addEventListener('click', function (e) { if (e.target.tagName === 'A') return; openItem(tr.getAttribute('data-code')); });
    });
  }

  function more() {
    var btn = $('b-more'); if (!btn) return;
    var shown = ST.offset + ROWS.length;
    btn.style.display = shown < TOTAL ? 'inline-block' : 'none';
    btn.textContent = 'تحميل المزيد (' + num(shown) + ' من ' + num(TOTAL) + ')';
  }

  function openItem(code) {
    api('dashboard/item/' + encodeURIComponent(code)).then(function (d) {
      var it = d.item || d || {};
      if ($('dlg-h')) $('dlg-h').textContent = (it.code || '') + ' — ' + (it.title || '');
      var rows = (d.events || []).map(function (e) {
        return '<tr><td>' + esc(String(e.at || '').slice(0, 16)) + '</td><td>' + esc(e.by || '—') + '</td><td>' + esc(e.status || '—') + '</td><td>' + esc(e.evidence || e.note || '—') + '</td></tr>';
      }).join('');
      var body = $('dlg-body');
      if (body) body.innerHTML = '<p style="margin:0 0 8px;color:#475569">' + esc(it.owner || '—') + ' · ' + esc(it.section || '—') + '</p>' +
        (rows ? '<table><thead><tr><th>الوقت</th><th>مين</th><th>الحالة</th><th>الإثبات</th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p style="color:#64748b">مفيش أحداث مسجلة على البند ده.</p>');
      if ($('dlg')) $('dlg').style.display = 'block';
    }).catch(function (e) { toast(e.message || 'تعذر فتح البند'); });
  }

  function load() {
    var qs = 'limit=' + ST.limit + '&offset=' + ST.offset + (ST.q ? '&q=' + encodeURIComponent(ST.q) : '') +
      (ST.status ? '&status=' + encodeURIComponent(ST.status) : '') + (ST.section ? '&section=' + encodeURIComponent(ST.section) : '');
    return api('dashboard/items?' + qs).then(function (d) { draw(d); more(); }).catch(function (e) {
      var tb = $('body'); if (tb) tb.innerHTML = '<tr><td colspan="5" style="color:#b91c1c">' + esc(e.message || 'تعذر التحميل') + '</td></tr>';
    });
  }

  function boot() {
    api('dashboard/summary').then(function (s) { kpis(s); statusChips(s); sections(s); }).catch(function () { });
    load();
    var q = $('q');
    if (q) {
      var tmr = null;
      q.addEventListener('input', function () { clearTimeout(tmr); tmr = setTimeout(function () { ST.q = q.value.trim(); ST.offset = 0; load(); }, 350); });
    }
    var sel = $('f-section');
    if (sel) sel.addEventListener('change', function () { ST.section = sel.value; ST.offset = 0; load(); });
    var st = $('f-status');
    if (st) st.addEventListener('change', function () { ST.status = st.value; ST.offset = 0; load(); });
    var bm = $('b-more');
    if (bm) bm.addEventListener('click', function () { ST.offset += ST.limit; load(); });
    var cl = $('dlg-x');
    if (cl) cl.addEventListener('click', function () { if ($('dlg')) $('dlg').style.display = 'none'; });
    var th = $('theme-sw');
    if (th) th.addEventListener('click', function () {
      var dark = document.documentElement.getAttribute('data-theme') !== 'dark';
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; p.theme = dark ? 'dark' : 'light'; localStorage.setItem('dz-prefs', JSON.stringify(p)); } catch (e) { }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.DZ_DASH = { load: load, state: ST };
})();
