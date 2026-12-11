/* webview.js — جوه تطبيق الموبايل (WebView) مفيش تاب جديد: اللينكات و window.open يفتحوا في نفس النافذة.
   المتصفح العادي والـPWA ما بيتغيرش فيهم حاجة. روابط blob: و data: سايبينها لأن نقلها في نفس النافذة بيقفل الشاشة. */
(function () {
  'use strict';
  var ua = navigator.userAgent || '';
  var android = /Android/.test(ua) && /; wv\)/.test(ua);
  var ios = /iPhone|iPad|iPod/.test(ua) && /AppleWebKit/.test(ua) && !/Safari\//.test(ua);
  if (!(window.ReactNativeWebView || android || ios)) return;

  var local = function (u) { return /^(blob|data):/i.test(String(u || '')); };
  // قبل الافتراضي بتاع المتصفح: شيل target=_blank (المعاينة في docpreview.js بتلتقط ملفات المرفقات قبلها)
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[target="_blank"]') : null;
    if (a && !local(a.getAttribute('href'))) a.removeAttribute('target');
  }, true);

  var open = window.open;
  window.open = function (url) {
    if (url && !local(url)) { window.location.assign(url); return null; }
    return open.apply(window, arguments);
  };
})();
