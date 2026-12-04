// بيعدّ ضغطات واتساب في صفحات الخطوط والمدن (من غير أي بيانات شخصية)
document.addEventListener('click', function (ev) {
  var a = ev.target.closest && ev.target.closest('a');
  var h = a ? a.getAttribute('href') || '' : '';
  if (/wa\.me\//.test(h)) {
    fetch('/api/site-event', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' }, body: JSON.stringify({ e: 'wa' }), keepalive: true }).catch(function () {});
  }
}, true);
