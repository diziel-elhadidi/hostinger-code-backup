// الصفحة نفسها تتراجع من السيرفر كل مرة (cache: no-cache)، فأي نشر جديد يظهر فوراً.
// عامل خدمة بسيط: يجعل التطبيق قابلاً للتثبيت ويعرض صفحة "لا يوجد اتصال" بدل صفحة خطأ المتصفح. لا يخزّن أي بيانات.
const CACHE = 'ops-shell-v2';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.add('/offline.html')).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => { if (e.request.mode !== 'navigate') return; e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => caches.match('/offline.html'))); });
// إشعارات الموبايل: السيرفر بيبعت الإشعار مشفّر، وهنا بيتعرض حتى لو التطبيق مقفول. الضغط عليه يفتح الصفحة المقصودة.
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch {} const url = d.url || '/'; const app = (url.match(/^\/(staff|client|supplier|driver)\//) || [])[1] || 'site';
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'ديزل', { body: d.body || '', icon: `/icons/${app}-192.png`, badge: `/icons/${app}-192.png`, tag: d.tag || undefined, renotify: !!d.tag, dir: 'rtl', lang: 'ar', data: { url } }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => cs.forEach((c) => c.postMessage({ type: 'notify' }))) ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || '/'; const base = url.split('#')[0];
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => { const c = cs.find((x) => new URL(x.url).pathname === base); if (c) { c.postMessage({ type: 'open', url }); return c.focus(); } return self.clients.openWindow(url); }));
});
