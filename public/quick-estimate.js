/* ============================================================================
   quick-estimate.js — تقدير سريع للزائر على الرئيسية (UI-323 · أمر main ١ يناير ٢٠٢٧)
   نسخة مبسّطة: مكان التحميل والوجهة وزر «قدّر السعر».
   • مفيش أي سعر داخلي ولا بيانات تشغيل في الصفحة — الأرقام بتتحسب على /calculator.
   • مفيش رقم مكتوب بالكود ولا نداء داخلي: بنبني رابط عادي بالمعاملات.
   ========================================================================== */
(function () {
  'use strict';
  if (window.__dzqeLoaded) return;
  var path = location.pathname.replace(/\/index\.html$/, '/');
  if (path !== '/' && path !== '') return;            // الرئيسية بس
  var host = document.getElementById('app');
  if (!host) return;
  window.__dzqeLoaded = true;

  function box() {
    var w = document.createElement('section');
    w.id = 'qe';
    w.setAttribute('aria-label', 'تقدير سريع لسعر النقل');
    w.innerHTML = ''
      + '<h2>قدّر سعر نقلتك</h2>'
      + '<p>اكتب من وإلى، وهنحسبلك تقدير مبدئي على صفحة الحاسبة — من غير تسجيل.</p>'
      + '<div class="qe-row">'
      + '  <label>من<input id="qe-from" placeholder="مثال: القاهرة" autocomplete="off"></label>'
      + '  <label>إلى<input id="qe-to" placeholder="مثال: أسيوط" autocomplete="off"></label>'
      + '  <button type="button" id="qe-go">قدّر السعر</button>'
      + '</div>'
      + '<p class="qe-note">التقدير استرشادي وبيتأكد من فريق التشغيل قبل الحجز.</p>';
    host.insertBefore(w, host.firstChild);
    var go = w.querySelector('#qe-go');
    go.addEventListener('click', function () {
      var f = String((w.querySelector('#qe-from') || {}).value || '').trim();
      var t = String((w.querySelector('#qe-to') || {}).value || '').trim();
      var q = [];
      if (f) q.push('from=' + encodeURIComponent(f));
      if (t) q.push('to=' + encodeURIComponent(t));
      location.href = '/calculator' + (q.length ? '?' + q.join('&') : '');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', box);
  else box();
})();
