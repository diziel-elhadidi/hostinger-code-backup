/* ==========================================================================
   kpichips.js — النسب على شاشات النظام نفسها (UJ-RP-7)
   بيحط شيب صغير جنب كل عميل في شاشة العملاء وشيب استخدام جنب كل عربية في شاشة الشاحنات،
   من نفس أرقام لوحة المؤشرات (/api/kpi/inline). قراءة فقط، ومش بيمس أي بيانات.
   التركيب: سطر <script> في index.html وبس — مفيش أي تعديل في راوتر app.js.
   ========================================================================== */
(function () {
  'use strict';
  if (window.__dzKpiChips) return;
  window.__dzKpiChips = true;
  var CACHE = {};      // entity -> { at, rows }
  var TTL = 60000;     // دقيقة واحدة
  var busy = false, timer = null;

  function entityFor() {
    var k = String(location.hash || '').replace(/^#\//, '').split('/')[0];
    if (k === 'clients' || k === 'suppliers') return 'parties';
    if (k === 'trucks' || k === 'trailers') return k === 'trucks' ? 'trucks' : null;
    return null;
  }
  function style() {
    if (document.getElementById('kpi-chip-css')) return;
    var s = document.createElement('style'); s.id = 'kpi-chip-css';
    s.textContent = '.kpi-chip{display:inline-block;margin-inline-start:6px;font-size:11px;font-weight:700;border-radius:999px;padding:1px 7px;background:rgba(0,163,163,.12);color:#00797a;vertical-align:middle;white-space:nowrap}' +
      '.kpi-chip.bad{background:rgba(179,38,30,.12);color:#b3261e}.kpi-chip.warn{background:rgba(230,167,0,.18);color:#8a5b00}';
    document.head.appendChild(s);
  }
  function paint(entity, rows) {
    var sel = entity === 'parties' ? 'a[href^="#/clients/"], a[href^="#/suppliers/"]' : 'a[href^="#/trucks/"]';
    var links = document.querySelectorAll('#main ' + sel);
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      var code = decodeURIComponent(String(a.getAttribute('href') || '').split('/')[2] || '');
      var d = rows[code];
      if (!d) continue;
      var host = a.parentNode;
      if (!host || host.querySelector('.kpi-chip')) continue;
      var txt = null, val = null;
      if (entity === 'parties') { if (d.on_time_pct != null) { txt = 'التزام ' + d.on_time_pct + '%'; val = d.on_time_pct; } }
      else if (d.pct != null) { txt = 'استخدام ' + d.pct + '%'; val = d.pct; }
      if (!txt) continue;
      var cls = val >= 80 ? '' : (val >= 50 ? ' warn' : ' bad');
      var sp = document.createElement('span');
      sp.className = 'kpi-chip' + cls;
      sp.title = entity === 'parties' ? ('نقلات ' + (d.ops || 0) + ' · إيراد ' + (d.revenue || 0)) : ('نقلات ' + (d.ops || 0));
      sp.textContent = txt;
      host.insertBefore(sp, a.nextSibling);
    }
  }
  async function run() {
    if (busy) return;
    var entity = entityFor();
    if (!entity) return;
    busy = true;
    try {
      style();
      var c = CACHE[entity];
      if (!c || Date.now() - c.at > TTL) {
        var r = await api('kpi/inline?e=' + entity);
        c = CACHE[entity] = { at: Date.now(), rows: (r && r.rows) || {} };
      }
      paint(entity, c.rows);
    } catch (e) { /* الشيب تحسين عرضي — ما يعطّلش الشاشة */ }
    finally { busy = false; }
  }
  function later() { clearTimeout(timer); timer = setTimeout(run, 350); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', later); else later();
  window.addEventListener('hashchange', later);
  try {
    var mo = new MutationObserver(function () { later(); });
    document.addEventListener('DOMContentLoaded', function () { var m = document.getElementById('main') || document.body; mo.observe(m, { childList: true, subtree: true }); });
    if (document.readyState !== 'loading') { var m0 = document.getElementById('main') || document.body; mo.observe(m0, { childList: true, subtree: true }); }
  } catch (e) { }
})();
