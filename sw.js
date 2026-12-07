// Service worker للإشعارات على الويب. مسجّل على نطاق ضيّق (push/) عشان ميتعارضش
// مع service worker بتاع Flutter. شغّال لما إعدادات Firebase للويب تتظبط.
self.addEventListener('install', function (event) {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = {}; }
  var title = (data.notification && data.notification.title) || 'ديزل';
  var body = (data.notification && data.notification.body) || '';
  event.waitUntil(self.registration.showNotification(title, { body: body, icon: '../icons/5-dz-192.png' }));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (list) {
    for (var i = 0; i < list.length; i++) { if ('focus' in list[i]) return list[i].focus(); }
    if (self.clients.openWindow) return self.clients.openWindow('../');
  }));
});
