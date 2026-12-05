// الصفحة نفسها تتراجع من السيرفر كل مرة (cache: no-cache)، فأي نشر جديد يظهر فوراً.
// عامل خدمة بسيط: يجعل التطبيق قابلاً للتثبيت ويعرض صفحة "لا يوجد اتصال" بدل صفحة خطأ المتصفح. لا يخزّن أي بيانات.
const CACHE = 'ops-shell-v4';
const OFFLINE = '/offline.html', GAME = '/boot-fail.js';   // اللعبة بتتخزن عشان تشتغل والنت مقطوع
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => Promise.all([OFFLINE, GAME].map((u) => c.add(new Request(u, { cache: 'reload' }))))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// الصفحة من السيرفر دايماً. لو الاتصال فشل: محاولة تانية بعد لحظة، وصفحة "لا يوجد اتصال" آخر حل بس.
// الطلب اللي بيتلغي (تنقل سريع أو إعادة تحميل) ما يعرضش "لا يوجد اتصال" — كان ده سبب ظهور الصفحة والنت شغال.
async function pageOrOffline(req) {
  let lastErr = null;
  for (let i = 0; i < 2; i++) { try { return await fetch(req, { cache: 'no-cache' }); } catch (err) { lastErr = err; if (req.signal && req.signal.aborted) throw err; if (i === 0) await new Promise((r) => setTimeout(r, 700)); } }
  const off = await caches.match(OFFLINE); if (off) return off; throw lastErr;
}
self.addEventListener('fetch', (e) => { if (e.request.method === 'GET' && new URL(e.request.url).pathname === GAME) { e.respondWith(caches.match(GAME).then((hit) => { const net = fetch(e.request).then((r) => { if (r && r.ok) caches.open(CACHE).then((c) => c.put(GAME, r.clone())); return r; }).catch(() => hit); return hit || net; })); return; } if (e.request.mode !== 'navigate' || e.request.method !== 'GET') return; e.respondWith(pageOrOffline(e.request)); });
// إشعارات الموبايل: السيرفر بيبعت الإشعار مشفّر، وهنا بيتعرض حتى لو التطبيق مقفول. الضغط عليه يفتح الصفحة المقصودة.
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch {} const url = d.url || '/'; const app = (url.match(/^\/(staff|client|supplier|driver)\//) || [])[1] || 'site';
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'ديزل', { body: d.body || '', icon: `/icons/${app}-192.png?v=2026-11-04d`, badge: `/icons/${app}-192.png?v=2026-11-04d`, tag: d.tag || undefined, renotify: !!d.tag, dir: 'rtl', lang: 'ar', data: { url } }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => cs.forEach((c) => c.postMessage({ type: 'notify' }))) ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || '/'; const base = url.split('#')[0];
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => { const c = cs.find((x) => new URL(x.url).pathname === base); if (c) { c.postMessage({ type: 'open', url }); return c.focus(); } return self.clients.openWindow(url); }));
});
