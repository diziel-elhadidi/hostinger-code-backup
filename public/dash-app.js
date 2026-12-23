/* dash-app.js — منطق شاشة «سجل البنود» (/dashboard).
   الملف ده كان ناقص: private/dash.html بيحمّله من /dash-app.js ومفيش ملف ولا راوت — الصفحة كانت هيكل فاضي.
   كل البيانات من راوتات موجودة: GET /api/dashboard/summary · GET /api/dashboard/items · GET /api/dashboard/item/:code
   قراءة بس. ومفيش innerHTML خالص: كل عنصر بيتبني بـcreateElement وtextContent، فمفيش أي حقن HTML.
   النصوص كلها عبر tr(key) — بتستعمل window.dzI18nKey لو موجود (محرك الترجمة)، وإلا النص العربي الافتراضي. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  // ---- النصوص: مفتاح + نص عربي افتراضي (محرك الترجمة بياخد المفتاح) ----
  var AR = {
    'dash.kpi.items': 'البنود',
    'dash.kpi.linked': 'موصولة',
    'dash.kpi.nolink': 'بلا رابط',
    'dash.sub': 'كل بند وحالته ورابطه — قراءة فقط، من نفس أرقام النظام',
    'dash.all': 'الكل',
    'dash.allSections': 'كل الأقسام',
    'dash.noItems': 'مفيش بنود مطابقة للفلتر ده.',
    'dash.noLink': 'بلا رابط',
    'dash.open': 'افتح',
    'dash.more': 'تحميل المزيد',
    'dash.loading': 'بيحمّل…',
    'dash.allRows': 'دي كل الصفوف',
    'dash.noEvents': 'مفيش أحداث مسجلة على البند ده.',
    'dash.th.at': 'الوقت',
    'dash.th.by': 'مين',
    'dash.th.status': 'الحالة',
    'dash.th.evidence': 'الإثبات',
    'dash.err': 'تعذر التحميل',
    'dash.errOpen': 'تعذر فتح البند'
  };
  // محرك الترجمة: dzI18nKey لو الصفحة حطّاه، وإلا كتالوج /i18n-en.js (window.I18N_EN) لو اللغة إنجليزي.
  function lang() { try { return String((JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}).lang || 'ar'); } catch (e) { return 'ar'; } }
  function tr(key) {
    try { if (typeof window.dzI18nKey === 'function') { var v = window.dzI18nKey(key); if (v) return v; } } catch (e) { }
    if (lang() === 'en') {
      var C = window.I18N_EN || {};
      var byKey = C[key];                                   // مفتاح مباشر (dash.*)
      if (byKey) return byKey;
      var byAr = C[AR[key]];                                // أو بالنص العربي الأصلي (شكل كتالوج النظام)
      if (byAr) return byAr;
    }
    return AR[key] || key;
  }

  // ---- بناء عناصر (مفيش HTML خام) ----
  function el(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'text') n.textContent = String(v);
      else if (k === 'cls') n.className = String(v);
      else if (k === 'on') n.addEventListener('click', v);
      else if (k === 'style') n.setAttribute('style', String(v));
      else n.setAttribute(k, String(v));
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      if (Array.isArray(c)) { c.forEach(function (x) { if (x != null && x !== false) n.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); }); continue; }
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return n;
  }
  function clear(n) { if (n) while (n.firstChild) n.removeChild(n.firstChild); }

  var ST = { q: '', status: '', section: '', offset: 0, limit: 200 };
  var TOTAL = 0, ROWS = [];

  // نسخة الدالة المشتركة من twofa.js — dash.html مابيحمّلش twofa.js، والواجهة هنا كانت
  // بتعرض j.error العربي دايمًا حتى لو المستخدم على إنجليزي (بند error-en-ui).
  if (!window.dzErrOf) window.dzErrOf = function (j) {
    var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
    var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
    if (en && j && j.error_en) return String(j.error_en);
    return (j && j.error) ? String(j.error) : '';
  };
  function api(path) {
    return fetch('/api/' + path, { credentials: 'same-origin', headers: { 'X-Requested-With': 'app', 'X-App-Area': 'dash' } })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(window.dzErrOf(j) || tr('dash.err')); return j; }); });
  }
  function num(n) { return (Number(n) || 0).toLocaleString('en-US'); }
  function toast(t) { var box = $('toast'); if (!box) return; box.textContent = t; box.style.display = 'block'; setTimeout(function () { box.style.display = 'none'; }, 2600); }

  function kpis(s) {
    var t = (s && s.totals) || {}, box = $('kpis'); if (!box) return;
    clear(box);
    [['dash.kpi.items', t.items, ''], ['dash.kpi.linked', t.with_link, ''], ['dash.kpi.nolink', t.no_link, (t.no_link ? 'warn' : '')]].forEach(function (x) {
      box.appendChild(el('div', { cls: 'kpi ' + (x[2] || '') }, tr(x[0]), el('b', { text: num(x[1]) })));
    });
    var sub = $('sub'); if (sub) sub.textContent = tr('dash.sub');
  }

  function statusChips(s) {
    var chips = $('chips'); if (!chips) return;
    var list = ((s && s.by_status) || []).map(function (x) { return x.status; });
    clear(chips);
    if (!list.length) return;
    [''].concat(list).forEach(function (v) {
      chips.appendChild(el('button', { cls: 'chip' + (ST.status === v ? ' on' : ''), 'data-st': v, on: function () { ST.status = v; ST.offset = 0; load(); } }, v || tr('dash.all')));
    });
  }

  function sections(s) {
    var sel = $('f-section'); if (!sel) return;
    var cur = ST.section; clear(sel);
    sel.appendChild(el('option', { value: '' }, tr('dash.allSections')));
    ((s && s.sections) || []).forEach(function (x) {
      sel.appendChild(el('option', { value: x.section }, x.section + ' (' + num(x.total) + ')'));
    });
    sel.value = cur || '';
  }

  function rowEl(r) {
    var cells = [
      el('td', { cls: 'c', text: r.code || '' }),
      el('td', {}, el('span', { text: r.title || '' }), r.section ? el('div', { style: 'color:#64748b;font-size:11px', text: r.section }) : null),
      el('td', {}, el('span', { cls: 'st', text: r.status || '—' })),
      el('td', { text: r.owner || '—' }),
      el('td', {}, r.has_link
        ? el('a', { href: r.link || '#', target: '_blank', rel: 'noopener' }, tr('dash.open'))
        : el('span', { style: 'color:#b45309', text: tr('dash.noLink') }))
    ];
    var tr_ = el('tr', { style: 'cursor:pointer' }, cells);
    tr_.addEventListener('click', function (e) { if (e.target && e.target.tagName === 'A') return; openItem(r.code); });
    return tr_;
  }

  function draw(d) {
    TOTAL = Number(d.total) || 0; ROWS = d.rows || [];
    var tb = $('body'); if (!tb) return;
    clear(tb);
    if (!ROWS.length) { tb.appendChild(el('tr', {}, el('td', { colspan: 5, style: 'color:#64748b', text: tr('dash.noItems') }))); return; }
    ROWS.forEach(function (r) { tb.appendChild(rowEl(r)); });
  }

  function more() {
    var btn = $('b-more'); if (!btn) return;
    var shown = ST.offset + ROWS.length;
    btn.style.display = shown < TOTAL ? 'inline-block' : 'none';
    btn.textContent = tr('dash.more') + ' (' + num(shown) + ' / ' + num(TOTAL) + ')';
  }

  function openItem(code) {
    api('dashboard/item/' + encodeURIComponent(code)).then(function (d) {
      var it = d.item || d || {};
      var h = $('dlg-h'); if (h) h.textContent = (it.code || '') + ' — ' + (it.title || '');
      var body = $('dlg-body'); if (!body) return;
      clear(body);
      body.appendChild(el('p', { style: 'margin:0 0 8px;color:#475569', text: (it.owner || '—') + ' · ' + (it.section || '—') }));
      var evs = d.events || [];
      if (!evs.length) { body.appendChild(el('p', { style: 'color:#64748b', text: tr('dash.noEvents') })); }
      else {
        var thead = el('thead', {}, el('tr', {}, [tr('dash.th.at'), tr('dash.th.by'), tr('dash.th.status'), tr('dash.th.evidence')].map(function (x) { return el('th', { text: x }); })));
        var tbody = el('tbody', {}, evs.map(function (e) {
          return el('tr', {},
            el('td', { text: String(e.at || '').slice(0, 16) }),
            el('td', { text: e.by || '—' }),
            el('td', { text: e.status || '—' }),
            el('td', { text: e.evidence || e.note || '—' }));
        }));
        body.appendChild(el('table', {}, thead, tbody));
      }
      var dlg = $('dlg'); if (dlg) dlg.style.display = 'block';
    }).catch(function (e) { toast(e.message || tr('dash.errOpen')); });
  }

  function load() {
    var qs = 'limit=' + ST.limit + '&offset=' + ST.offset + (ST.q ? '&q=' + encodeURIComponent(ST.q) : '') +
      (ST.status ? '&status=' + encodeURIComponent(ST.status) : '') + (ST.section ? '&section=' + encodeURIComponent(ST.section) : '');
    return api('dashboard/items?' + qs).then(function (d) { draw(d); more(); }).catch(function (e) {
      var tb = $('body'); if (!tb) return; clear(tb);
      tb.appendChild(el('tr', {}, el('td', { colspan: 5, style: 'color:#b91c1c', text: e.message || tr('dash.err') })));
    });
  }

  function boot() {
    api('dashboard/summary').then(function (s) { kpis(s); statusChips(s); sections(s); }).catch(function () { });
    load();
    var q = $('q');
    if (q) { var tmr = null; q.addEventListener('input', function () { clearTimeout(tmr); tmr = setTimeout(function () { ST.q = q.value.trim(); ST.offset = 0; load(); }, 350); }); }
    var sel = $('f-section');
    if (sel) sel.addEventListener('change', function () { ST.section = sel.value; ST.offset = 0; load(); });
    var st = $('f-status');
    if (st) st.addEventListener('change', function () { ST.status = st.value; ST.offset = 0; load(); });
    var bm = $('b-more');
    if (bm) bm.addEventListener('click', function () { bm.textContent = tr('dash.loading'); ST.offset += ST.limit; load(); });
    var cl = $('dlg-x');
    if (cl) cl.addEventListener('click', function () { var d = $('dlg'); if (d) d.style.display = 'none'; });
    var th = $('theme-sw');
    if (th) th.addEventListener('click', function () {
      var dark = document.documentElement.getAttribute('data-theme') !== 'dark';
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; p.theme = dark ? 'dark' : 'light'; localStorage.setItem('dz-prefs', JSON.stringify(p)); } catch (e) { }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.DZ_DASH = { load: load, state: ST, tr: tr, AR: AR };
})();
