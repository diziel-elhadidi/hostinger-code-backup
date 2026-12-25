/* demobanner.js — شريط وضع العرض + تحذيرات الأدمن. ملف مستقل، لا يمس app.js */
(function () {
  'use strict';
/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  return (j && j.error) ? String(j.error) : '';
};

  var API = '/api/demo';
  function css() {
    if (document.getElementById('demo-style')) return;
    var s = document.createElement('style');
    s.id = 'demo-style';
    s.textContent =
      '#demo-bar{position:fixed;top:0;left:0;right:0;z-index:100000;background:#B45309;color:#fff;' +
      'font:600 14px/1.6 system-ui,"Cairo",sans-serif;padding:8px 14px;display:flex;gap:12px;align-items:center;' +
      'justify-content:center;box-shadow:0 2px 10px rgba(0,0,0,.35);text-align:center;flex-wrap:wrap}' +
      '#demo-bar b{background:rgba(0,0,0,.28);padding:1px 7px;border-radius:6px}' +
      '#demo-bar button{font:inherit;background:#fff;color:#7c2d12;border:0;border-radius:7px;padding:4px 12px;cursor:pointer}' +
      '#demo-warn{position:fixed;bottom:0;left:0;right:0;z-index:99999;background:#7f1d1d;color:#fff;' +
      'font:600 13px/1.6 system-ui,"Cairo",sans-serif;padding:7px 14px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap}' +
      '#demo-warn span{background:rgba(0,0,0,.25);padding:1px 8px;border-radius:6px}' +
      '#demo-pill{position:fixed;bottom:10px;left:10px;z-index:99998;background:#1e293b;color:#cbd5e1;border:0;' +
      'border-radius:8px;font:500 12px/1 system-ui,"Cairo",sans-serif;padding:7px 10px;opacity:.55;cursor:pointer}' +
      '#demo-pill:hover{opacity:1}';
    document.head.appendChild(s);
  }
  function bar(on) {
    css();
    var old = document.getElementById('demo-bar');
    if (!on) { if (old) old.remove(); document.body.style.paddingTop = ''; return; }
    if (old) return;
    var d = document.createElement('div');
    d.id = 'demo-bar';
    d.setAttribute('role', 'status');
    d.innerHTML = '<span>وضع العرض — <b>هذه بيانات تجريبية</b> وليست حقيقية</span>';
    var b = document.createElement('button');
    b.textContent = 'إلغاء وضع العرض';
    b.onclick = function () { post('off'); };
    d.appendChild(b);
    document.body.appendChild(d);
    document.body.style.paddingTop = '44px';
  }
  function warn(list) {
    var old = document.getElementById('demo-warn');
    if (!list || !list.length) { if (old) old.remove(); return; }
    css();
    if (old) old.remove();
    var d = document.createElement('div');
    d.id = 'demo-warn';
    list.forEach(function (w) { var s = document.createElement('span'); s.textContent = w.text; d.appendChild(s); });
    document.body.appendChild(d);
  }
  function pill(on) {
    var old = document.getElementById('demo-pill');
    if (old) old.remove();
    if (!on) return;
    css();
    var b = document.createElement('button');
    b.id = 'demo-pill';
    b.textContent = 'وضع العرض';
    b.title = 'إظهار بيانات التيست في جلستك بس';
    b.onclick = function () { post('on'); };
    document.body.appendChild(b);
  }
  function post(what) {
    fetch(API + '/' + what, { method: 'POST', credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (j) {
        if (dzErrOf(j)) { alert(dzErrOf(j)); return; }
        location.reload();
      })
      .catch(function () { location.reload(); });
  }
  function load() {
    fetch(API, { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j) return;
        var dev = false; try { dev = new URLSearchParams(location.search).get('dev') === '1'; } catch (e) { dev = false; }
        bar(!!j.on);
        // 2026-12-11: تحذيرات الإعدادات والزر مايظهروش لغير الديفيلوبر (?dev=1)
        if (dev) { warn(j.warn || []); pill(!!j.admin && !j.on); } else { warn([]); pill(false); }
      })
      .catch(function () { });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else load();
})();
