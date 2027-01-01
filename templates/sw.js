// عامل الخدمة: يجعل التطبيق قابلًا للتثبيت، ويخزّن الأصول الثابتة (JS/CSS/خطوط/أيقونات) حتى يفتح بسرعة
// وعلى شبكة ضعيفة، ويعرض صفحة "لا يوجد اتصال" بدل صفحة خطأ المتصفح.
// الصفحة نفسها بتتراجع من السيرفر كل مرة (فأي نشر جديد يظهر فوراً)، ونداءات /api/ ما بتتحفظش أبداً.
const CACHE = (new URL(self.location.href)).searchParams.get('v') || 'ops-shell-dev';   // PROD-STATIC-BYPASS-SW-INDEX: الاسم النهائي بيتحسب على السيرفر من محتوى الملف (swcache.js)   // 2026-12-21: الرقم كان ثابت والسيرفر بيقدّم sw.js كملف ثابت فالمعالج مش بيشتغل → الكاش مايتصفّرش أبدًا. دلوقتي بيتقري من ?v= في رابط التسجيل   // __BUILD__ بيستبدله السيرفر برقم بصمة البناء عند التقديم → كاش جديد مع كل نشر
const OFFLINE = '/offline.html', GAME = '/boot-fail.js';   // const OFFLINE = '/offline.html', GAME = '/boot-fail.js';   // اللعبة تُخزَّن حتى تعمل والنت مقطوع
const SHELL = [OFFLINE, GAME];
const STATIC_DIR = /^\/(?:icons|fonts)\//;                 // مجلدات أصول ثابتة
const STATIC_FILE = /^\/(?:app\.[a-f0-9]{6,40}\.js|style\.css|boot-fail\.js|favicon\.ico)$/;   // 2026-12-21: app.js بالاسم المجرّد كان بيتخزن سنة immutable → أي صفحة قديمة تفضل على كود قديم
const MAX_ASSETS = 80;
const isStatic = (p) => STATIC_DIR.test(p) || STATIC_FILE.test(p);
// التثبيت لا يفشل لو أصل واحد رجّع خطأ (بوابة/403): النسخة الجديدة يجب أن تتفعّل حتى تزيل القديمة
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// الصفحة من السيرفر دايماً. لو الاتصال فشل: محاولة تانية بعد لحظة، وصفحة "لا يوجد اتصال" آخر حل بس.
// الطلب الذي يُلغى (تنقل سريع أو إعادة تحميل) لا يعرض "لا يوجد اتصال" — كان هذا سبب ظهور الصفحة والنت شغال.
async function pageOrOffline(req) {
  let lastErr = null;
  for (let i = 0; i < 2; i++) { try { return await fetch(req, { cache: 'no-cache' }); } catch (err) { lastErr = err; if (req.signal && req.signal.aborted) throw err; if (i === 0) await new Promise((r) => setTimeout(r, 700)); } }
  const off = await caches.match(OFFLINE); if (off) return off; throw lastErr;
}
// أصل ثابت: من الكاش فورًا إن وُجد، والتحديث يحدث في الخلفية للطلب الذي يليه.
// روابط الأصول متغيرة مع كل نشر (?v=hash)، فالملف الجديد يأخذ رابطًا جديدًا ولا يُقدَّم من الكاش.
// أصل ثابت: الشبكة الأول (أسرع فتح)، والتخزين في الخلفية للاستخدام وقت انقطاع النت — إصلاح 2026-12-06
function assetFromCache(req) {
  return fetch(req).then((r) => {
    if (r && r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).then(() => trim(c)).catch(() => {}); }
    return r;
  }).catch((e) => caches.open(CACHE).then((c) => c.match(req)).then((hit) => { if (hit) return hit; throw e; }));
}
async function trim(c) { try { const ks = await c.keys(); if (ks.length > MAX_ASSETS) await Promise.all(ks.slice(0, ks.length - MAX_ASSETS).map((k) => c.delete(k))); } catch {} }
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url; try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return;          // جوجل وأي مصدر خارجي: زي ما هو
  //   تطبيق العميل (Flutter) على /app/client/: لا نعترض ولا طلبًا واحدًا له — لا تنقّل ولا أصول.
  // أي تدخّل هنا بيسيب نسخة قديمة/صفحة قفل مكان التطبيق بعد التثبيت.
  if (/^\/app\/client(\/|$)/.test(url.pathname)) return;
  if (url.pathname === GAME) { e.respondWith(caches.match(GAME).then((hit) => { const net = fetch(req).then((r) => { if (r && r.ok) caches.open(CACHE).then((c) => c.put(GAME, r.clone())); return r; }).catch(() => hit); return hit || net; })); return; }
  if (req.mode === 'navigate') { e.respondWith(pageOrOffline(req)); return; }
  if (isStatic(url.pathname)) e.respondWith(assetFromCache(req).catch(() => Response.error()));
});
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
