// sw-ready.js — سقف زمني على انتظار الـService Worker (ملف مشترك بين لوحة التحكم وصفحة الشات)
// CONSOLE-SIGNOUT-DEAD + CHAT-PUSH-SW-READY (١ يناير ٢٠٢٧): `navigator.serviceWorker.ready` مابتحلّش **أبدًا**
//   لو مفيش Service Worker مسجّل على المتصفح، فأي `await` عليها بعلّق اللي بعده للأبد — زرار «خروج» وقف
//   قبل ما يبعت الطلب، وزرار «فعّل الإشعارات» في الشات قعد مقفول ومفيش رسالة.
//   القاعدة: أي انتظار لحاجة ممكن ماتحلّش يبقى ورا سقف، والتايمر بيتشال بعد الحسم.
(function (root) {
  'use strict';
  var MS = 800;
  function supported() { return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  // بترجّع registration أو null (مش بترمي) — وبتخلص في كل الأحوال خلال MS
  function ready(ms) {
    if (!supported()) return Promise.resolve(null);
    var tid = 0;
    var cap = new Promise(function (res) { tid = setTimeout(function () { res(null); }, Math.max(50, +ms || MS)); });
    return Promise.race([navigator.serviceWorker.ready, cap])
      .catch(function () { return null; })
      .then(function (r) { return r || null; })
      .then(function (r) { clearTimeout(tid); return r; }, function (e) { clearTimeout(tid); return null; });
  }
  root.dzSwReady = { ms: MS, supported: supported, ready: ready };
})(typeof window !== 'undefined' ? window : this);
