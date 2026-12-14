/* Diziel — شريط حالة الطقس في فوتر الموقع العام.
   ملف مستقل، بدون اعتماديات. لو أي حاجة فشلت مش بيرسم أي عنصر. */
(function () {
  'use strict';
  if (window.__dzWxLoaded) { return; }
  window.__dzWxLoaded = true;

  var ENDPOINT = '/weather.php';
  var data = null;
  var node = null;
  var styleDone = false;

  function lang() {
    var l = (document.documentElement.getAttribute('lang') || 'ar').toLowerCase();
    return l.indexOf('en') === 0 ? 'en' : 'ar';
  }
  function T(ar, en) { return lang() === 'en' ? en : ar; }

  var ICON = {
    sun:    '<circle cx="8.5" cy="8.5" r="3.4"/><path d="M8.5 1.4v1.7M8.5 13.9v1.7M1.4 8.5h1.7M13.9 8.5h1.7M3.5 3.5l1.2 1.2M12.3 12.3l1.2 1.2M13.5 3.5l-1.2 1.2M4.7 12.3l-1.2 1.2"/>',
    partly: '<circle cx="6.1" cy="6.1" r="2.5"/><path d="M6.1 1.2v1.3M1.2 6.1h1.3M2.6 2.6l.9.9M9.6 2.6l-.9.9"/><path d="M4.8 14.2h7.5a2.4 2.4 0 0 0 .2-4.7 3.3 3.3 0 0 0-6.2.8 2 2 0 0 0-1.5 3.9Z"/>',
    cloud:  '<path d="M4.6 13.6h7.7a2.5 2.5 0 0 0 .2-5 3.4 3.4 0 0 0-6.4.9 2.1 2.1 0 0 0-1.5 4.1Z"/>',
    rain:   '<path d="M4.6 11.2h7.7a2.5 2.5 0 0 0 .2-5 3.4 3.4 0 0 0-6.4.9 2.1 2.1 0 0 0-1.5 4.1Z"/><path d="M6.1 13.2v1.9M9 13.2v1.9M11.9 13.2v1.9"/>',
    storm:  '<path d="M4.6 11.2h7.7a2.5 2.5 0 0 0 .2-5 3.4 3.4 0 0 0-6.4.9 2.1 2.1 0 0 0-1.5 4.1Z"/><path d="M8.9 12.1l-1.7 2.6h1.7l-.6 2"/>',
    snow:   '<path d="M4.6 11.2h7.7a2.5 2.5 0 0 0 .2-5 3.4 3.4 0 0 0-6.4.9 2.1 2.1 0 0 0-1.5 4.1Z"/><path d="M6.2 13.4h.01M9 13.4h.01M11.8 13.4h.01M7.6 15.4h.01M10.4 15.4h.01"/>',
    fog:    '<path d="M2.6 5.6h11.8M1.4 8.8h12.2M2.6 12h10.4M5 15.2h7.6"/>',
    wind:   '<path d="M2 5.8h8.4a2 2 0 1 0-2-2M2 9.2h11.2a2 2 0 1 1-2 2M2 12.6h6.6"/>'
  };

  function svg(kind) {
    return '<svg class="dz-wx-ic" viewBox="0 0 17 17" fill="none" stroke="currentColor" ' +
      'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      (ICON[kind] || ICON.sun) + '</svg>';
  }

  function injectStyle() {
    if (styleDone || document.getElementById('dz-wx-style')) { styleDone = true; return; }
    var css = [
      '.dz-wx{display:flex;flex-wrap:wrap;align-items:center;gap:10px 22px;margin-top:30px;padding-top:16px;',
      'border-top:1px solid color-mix(in srgb,currentColor 18%,transparent);font-size:14px;line-height:1.35;',
      'color:inherit;opacity:.92}',
      '.dz-wx-h{display:inline-flex;align-items:center;gap:8px;font-size:13px;opacity:.7;white-space:nowrap}',
      '.dz-wx-h .dz-wx-ic{opacity:.85}',
      '.dz-wx-l{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;flex:1 1 auto;gap:8px 20px;list-style:none;margin:0;padding:0;margin-inline-start:44px}',
      '.dz-wx-l li{display:inline-flex;align-items:center;gap:7px;white-space:nowrap}',
      '.dz-wx-n{opacity:.8}',
      '.dz-wx-t{font-variant-numeric:tabular-nums;font-weight:600;letter-spacing:.2px}',
      '.dz-wx-c{font-size:13px;opacity:.66}',
      '.dz-wx-ic{width:17px;height:17px;flex:0 0 17px;opacity:.9}',
      '@media (max-width:680px){.dz-wx{flex-direction:column;align-items:stretch;gap:10px;margin-top:24px;font-size:13px}',
      '.dz-wx-l{display:grid;grid-template-columns:1fr 1fr;gap:9px 10px;margin-inline-start:0;width:100%}',
      '.dz-wx-l li{justify-content:flex-start}.dz-wx-c{display:none}',
      '.dz-wx-ic{width:15px;height:15px;flex-basis:15px}}'
    ].join('');
    var s = document.createElement('style');
    s.id = 'dz-wx-style';
    s.appendChild(document.createTextNode(css));
    (document.head || document.documentElement).appendChild(s);
    styleDone = true;
  }

  function build() {
    var L = lang();
    var box = document.createElement('div');
    box.className = 'dz-wx';
    box.setAttribute('data-dz-wx', '1');
    box.setAttribute('data-lang', L);
    box.setAttribute('dir', L === 'en' ? 'ltr' : 'rtl');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', L === 'en' ? 'Current weather in our cities' : 'حالة الطقس الآن في مدن التشغيل');

    var head = document.createElement('span');
    head.className = 'dz-wx-h';
    head.innerHTML = svg('sun') + '<span>' + (L === 'en' ? 'Weather now' : 'الطقس الآن') + '</span>';
    box.appendChild(head);

    var ul = document.createElement('ul');
    ul.className = 'dz-wx-l';
    for (var i = 0; i < data.cities.length; i++) {
      var c = data.cities[i];
      var li = document.createElement('li');
      var t = document.createElement('span');
      t.className = 'dz-wx-t';
      t.textContent = Math.round(c.t) + '°';
      var n = document.createElement('span');
      n.className = 'dz-wx-n';
      n.textContent = (c.n && (c.n[L] || c.n.ar)) || '';
      li.innerHTML = svg(c.i);
      li.appendChild(n);
      li.appendChild(t);
      var cond = document.createElement('span');
      cond.className = 'dz-wx-c';
      cond.textContent = (c.c && (c.c[L] || c.c.ar)) || '';
      li.appendChild(cond);
      ul.appendChild(li);
    }
    box.appendChild(ul);
    return box;
  }

  function mount() {
    if (!data || !data.cities || !data.cities.length) { return; }
    var foot = document.querySelector('footer.dz-foot');
    if (!foot) { return; }
    var host = foot.querySelector('.dz-wrap') || foot;
    var anchor = foot.querySelector('.dz-foot-bot');
    if (node && node.parentNode === host && node.getAttribute('data-lang') === lang()) {
      if (!anchor || node.nextSibling === anchor) { return; }
    }
    if (!node || node.getAttribute('data-lang') !== lang()) {
      if (node && node.parentNode) { node.parentNode.removeChild(node); }
      node = build();
    }
    injectStyle();
    host.insertBefore(node, anchor && anchor.parentNode === host ? anchor : null);
  }

  function load() {
    if (window.DZ_WX_DATA) { data = window.DZ_WX_DATA; mount(); return; }
    var url;
    try { url = new URL(ENDPOINT, location.origin).href; } catch (e) { url = ENDPOINT; }
    var req;
    try { req = fetch(url, { credentials: 'omit', cache: 'default' }); } catch (e) { return; }
    req.then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.ok || !j.cities || !j.cities.length) { return; }
        data = j;
        mount();
      })
      .catch(function () {});
  }

  function start() {
    load();
    var sync = function () { if (data) { mount(); } };
    if (window.MutationObserver) {
      var mo = new MutationObserver(sync);
      mo.observe(document.body, { childList: true, subtree: true });
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'dir'] });
    } else {
      var n = 0;
      var t = setInterval(function () { sync(); if (++n > 40) { clearInterval(t); } }, 400);
    }
    window.addEventListener('hashchange', function () { setTimeout(sync, 80); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
