'use strict';
// عامل خدمة تطبيق السائق الجديد (/app/driver/): إشعارات الموبايل بس. مفيش كاش للصفحات عشان ما نقدّمش نسخة قديمة.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
const BASE = '/app/driver/';
const toApp = (u) => { u = String(u || '/'); if (u.indexOf(BASE) === 0) return u; const hash = u.indexOf('#') >= 0 ? u.slice(u.indexOf('#')) : ''; return BASE + hash; };
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) {}
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'ديزل', { body: d.body || '', icon: BASE + 'icon-192.png', badge: BASE + 'icon-192.png', tag: d.tag || undefined, renotify: !!d.tag, dir: 'rtl', lang: 'ar', data: { url: toApp(d.url) } }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => cs.forEach((c) => c.postMessage({ type: 'notify' })))
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || BASE;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => new URL(x.url).pathname.indexOf(BASE) === 0);
    if (c) { c.postMessage({ type: 'open', url }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
