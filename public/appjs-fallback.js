/* DEF-058 (31 Dec 2026): replacement for the inline onerror on the app.js tag
   (CSP blocks inline event handlers). Same behaviour: if the hashed /app.<hash>.js is
   missing, load /app.js instead. */
(function () {
  document.addEventListener('error', function (e) {
    var t = e && e.target;
    if (!t || t.tagName !== 'SCRIPT' || !t.src) return;
    if (!/\/app\.[a-f0-9]{6,40}\.js/.test(t.src)) return;
    var s = document.createElement('script');
    s.src = t.src.replace(/\/app\.[a-f0-9]{6,40}\.js/, '/app.js');
    document.head.appendChild(s);
  }, true);
})();
