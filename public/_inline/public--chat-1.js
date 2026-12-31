/* 2026-12-08: تفعيل إشعارات المحادثة (web push) من صفحة المحادثة نفسها */
(function () {
  var btn = document.getElementById('pushbtn'), note = document.getElementById('pushnote');
  if (!btn) return;
  var ok = ('serviceWorker' in navigator) && ('Notification' in window) && ('PushManager' in window);
  if (!ok) { btn.hidden = true; if (note) note.hidden = true; return; }
  function b64ToU8(b64) { var p = '='.repeat((4 - b64.length % 4) % 4); var s = (b64 + p).replace(/-/g, '+').replace(/_/g, '/'); var raw = atob(s); var a = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i); return a; }
  function hide() { btn.hidden = true; if (note) note.hidden = true; }
  function show(m) { if (note) { note.hidden = false; note.textContent = m; } }
  function reg() { return navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () { return navigator.serviceWorker.ready; }); }
  reg().then(function (r) { return navigator.serviceWorker.ready.then(function () { return navigator.serviceWorker.getRegistration(); }); })
    .then(function (r) { if (!r) return; return r.pushManager.getSubscription().then(function (sub) { if (sub && Notification.permission === 'granted') hide(); }); })
    .catch(function () {});
  btn.addEventListener('click', function () {
    btn.disabled = true;
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') { btn.disabled = false; show('الإشعارات مقفولة من إعدادات المتصفح. افتح إعدادات الموقع في المتصفح وفعّل الإشعارات وجرب تاني.'); return; }
      fetch('/api/notify', { credentials: 'same-origin', headers: { 'X-Requested-With': 'app', 'x-app-area': 'chat' } })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j || !j.push_key) throw new Error('مفيش مفتاح إشعارات على السيرفر');
          return navigator.serviceWorker.ready.then(function (r) {
            return r.pushManager.getSubscription().then(function (ex) {
              return ex || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(j.push_key) });
            });
          }).then(function (sub) {
            return fetch('/api/notify/subscribe', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'x-app-area': 'chat' }, body: JSON.stringify(sub.toJSON()) })
              .then(function (r) { return r.json(); });
          });
        })
        .then(function (res) { if (!res || !res.ok) throw new Error((res && res.error) || 'تعذر الحفظ'); hide(); })
        .catch(function (e) { btn.disabled = false; show('تعذر تفعيل الإشعارات: ' + ((e && e.message) || '')); });
    });
  });
})();
