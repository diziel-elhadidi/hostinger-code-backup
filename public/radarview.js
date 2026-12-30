/* ==========================================================================
   radarview.js — شاشة «رادار العربيات الفاضية» (#/radar)
   UJ-DEP-22 (2026-12-21): الوكلاء في الرادار — كل عربية فاضية بتظهر بوكيلها ومالكها.
   البيانات: /api/radar/empty-trucks (الموديول radar.js). التركيب: <script> في index.html + سطر في راوتر app.js.
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageRadar) return;
  var Q = '', AGENT = '', ONLY_LIVE = false;

  function css() {
    if (document.getElementById('radar-css')) return;
    var s = document.createElement('style'); s.id = 'radar-css';
    s.textContent = [
      '.rd-scroll{overflow-x:auto;max-width:100%}',
      '.rd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:10px 0}',
      '.rd-c{background:var(--card,#fff);border:1px solid var(--line);border-radius:12px;padding:12px 14px}',
      '.rd-c .l{font-size:12.5px;color:var(--mut,#667089);font-weight:700}',
      '.rd-c .n{font-size:24px;font-weight:800}',
      '.rd-c.bad{border-inline-start:4px solid #b3261e}.rd-c.warn{border-inline-start:4px solid #E6A700}.rd-c.ok{border-inline-start:4px solid #1a7f4b}',
      '.rd-tbl{width:100%;border-collapse:collapse;font-size:13px}',
      '.rd-tbl th,.rd-tbl td{border-bottom:1px solid var(--line);padding:7px 8px;text-align:right}',
      '.rd-tbl th{background:rgba(0,0,0,.03);font-size:12px;color:var(--mut,#667089)}',
      '.rd-tbl td.n{direction:ltr;text-align:left;font-variant-numeric:tabular-nums}',
      '.rd-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}',
      '.rd-live{color:#1a7f4b;font-weight:700}.rd-stale{color:#E6A700;font-weight:700}.rd-none{color:#b3261e;font-weight:700}'
    ].join('');
    document.head.appendChild(s);
  }
  function nf(v) { return v == null || v === '' ? '—' : Number(v).toLocaleString('en-US'); }
  function table(head, rows) {
    return h('div', { class: 'rd-scroll' }, h('table', { class: 'rd-tbl' },
      h('thead', {}, h('tr', {}, head.map(function (x) { return h('th', {}, x); }))), h('tbody', {}, rows)));
  }
  function card(label, val, cls) { return h('div', { class: 'rd-c' + (cls ? ' ' + cls : '') }, h('div', { class: 'l' }, label), h('div', { class: 'n' }, val)); }

  window.pageRadar = async function (main) {
    css();
    var box = h('div', {});
    var search = h('input', { type: 'text', placeholder: 'ابحث باللوحة أو كود العربية أو الوكيل', value: Q, style: 'padding:6px 10px;border:1px solid var(--line);border-radius:8px;font-family:inherit;min-width:240px' });
    search.oninput = function () { Q = search.value.trim(); draw(box); };
    var agSel = h('select', { style: 'padding:6px 10px;border:1px solid var(--line);border-radius:8px;font-family:inherit' });
    agSel.onchange = function () { AGENT = agSel.value; draw(box); };
    var liveCk = h('input', { type: 'checkbox', checked: ONLY_LIVE });
    liveCk.onchange = function () { ONLY_LIVE = liveCk.checked; draw(box); };
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'رادار العربيات الفاضية'), h('span', { class: 'sp' }),
      h('div', { class: 'rd-bar' }, search, agSel, h('label', { style: 'display:flex;gap:6px;align-items:center' }, liveCk, 'مواقع مباشرة بس'))), box);

    async function draw(target) {
      var r;
      try { r = await api('radar/empty-trucks'); }
      catch (e) { target.replaceChildren(h('div', { class: 'err' }, e.message || 'تعذّرت قراءة الرادار')); return; }
      var rows = (r.trucks || []);
      var agents = {};
      rows.forEach(function (t) { if (t.agent) agents[t.agent] = t.agent_name || t.agent; });
      var keep = agSel.value;
      agSel.replaceChildren(h('option', { value: '' }, 'كل الوكلاء'), Object.keys(agents).sort().map(function (a) { return h('option', { value: a, selected: keep === a }, agents[a] + ' (' + a + ')'); }));
      AGENT = agSel.value;
      var live = rows.filter(function (t) { return t.last && t.last.state === 'live'; }).length;
      var stale = rows.filter(function (t) { return t.last && t.last.state !== 'live'; }).length;
      var none = rows.filter(function (t) { return !t.last; }).length;
      var withAgent = rows.filter(function (t) { return !!t.agent; }).length;
      var list = rows.filter(function (t) {
        if (AGENT && String(t.agent || '') !== AGENT) return false;
        if (ONLY_LIVE && !(t.last && t.last.state === 'live')) return false;
        if (!Q) return true;
        var hay = [t.truck, t.plate, t.agent, t.agent_name, t.owner, t.supplier, t.type].join(' ');
        return hay.indexOf(Q) >= 0;
      });
      target.replaceChildren(
        h('div', { class: 'rd-grid' },
          card('عربيات فاضية', nf(r.count), 'ok'),
          card('مواقع مباشرة (أقل من ١٥ د)', nf(live), live ? 'ok' : 'warn'),
          card('مواقع قديمة', nf(stale), stale ? 'warn' : ''),
          card('بدون موقع', nf(none), none ? 'bad' : ''),
          card('عليها وكيل', nf(withAgent) + ' / ' + nf(rows.length), withAgent === rows.length ? 'ok' : 'warn')),
        h('p', { class: 'muted' }, 'الرادار يعرض العربيات التي ليست في نقلة (ليست مسلَّمة ولا مقفولة ولا ملغاة). الموقع يأتي من تطبيق السائق كل ٥ دقائق، وما تجاوز ١٥ دقيقة يُحسب «قديمًا». الوكيل والمالك من ملف العربية.'),
        table(['العربية', 'اللوحة', 'النوع', 'الحمولة', 'حالة العربية', 'الوكيل', 'المالك', 'المورد', 'آخر موقع', 'دقة الموقع'], list.map(function (t) {
          return h('tr', {},
            h('td', { dir: 'ltr' }, t.truck),
            h('td', {}, t.plate || '—'),
            h('td', {}, t.type || '—'),
            h('td', { class: 'n' }, t.tons == null ? '—' : t.tons),
            h('td', {}, t.status || '—'),
            h('td', {}, t.agent ? (t.agent_name || '—') + ' · ' + t.agent : '—'),
            h('td', {}, t.owner || '—'),
            h('td', {}, t.supplier || '—'),
            h('td', {}, t.last ? h('span', { class: t.last.state === 'live' ? 'rd-live' : 'rd-stale' }, 'من ' + nf(t.last.age_min) + ' د') : h('span', { class: 'rd-none' }, 'لا يوجد موقع')),
            h('td', { class: 'n' }, t.last && t.last.acc != null ? Math.round(t.last.acc) + ' م' : '—'));
        })), 'لا توجد عربيات فارغة مطابقة.');
    }
    await draw(box);
  };
})();
