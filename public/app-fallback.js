/* app-fallback.js — DEF-058 (٣١ ديسمبر ٢٠٢٦)
   الـonerror الإنلاين اللي كان على تاج app.js (بديل لو الملف المبعزق بالـhash رجّع ٤٠٤)
   كان بيتحظّر بـCSP. البديل هنا ملف خارجي بيلتقط فشل تحميل أي سكريبت في مرحلة الـcapture
   ويجرّب /app.js بدل الاسم المبعزق — من غير أي كود إنلاين في الصفحة. */
(function () {
  var done = false;
  function loadPlain() {
    if (done) return; done = true;
    try {
      var s = document.createElement('script');
      s.src = '/app.js';
      s.async = false;
      document.head.appendChild(s);
    } catch (e) {}
  }
  window.addEventListener('error', function (ev) {
    var t = ev && ev.target;
    if (!t || t.tagName !== 'SCRIPT' || !t.src) return;
    if (/\/app\.[a-f0-9]{6,40}\.js(\?|$)/.test(String(t.src))) loadPlain();
  }, true);
})();
