/* global importScripts, firebase, self */
importScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.6.0/firebase-messaging-compat.js');

let initDone = false;

async function initFirebaseFromApi() {
    if (initDone) return;
    const cfgUrl = new URL('api/public/firebase-web-config', self.registration.scope);
    const res = await fetch(cfgUrl.toString());
    if (!res.ok) {
        throw new Error('firebase_web_config_unavailable');
    }
    const json = await res.json();
    const d = json.data || {};
    if (!d.apiKey || !d.appId) {
        throw new Error('firebase_web_config_incomplete');
    }
    if (!firebase.apps.length) {
        firebase.initializeApp({
            apiKey: d.apiKey,
            appId: d.appId,
            messagingSenderId: d.messagingSenderId,
            projectId: d.projectId,
            authDomain: d.authDomain,
        });
    }
    initDone = true;
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        initFirebaseFromApi()
            .then(() => self.skipWaiting())
            .catch(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = event.notification?.data?.url || '/';
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
            for (const client of clientList) {
                if ('focus' in client) return client.focus();
            }
            if (self.clients.openWindow) return self.clients.openWindow(url);
        })
    );
});

initFirebaseFromApi()
    .then(() => {
        const messaging = firebase.messaging();
        messaging.onBackgroundMessage((payload) => {
            const title = payload.notification?.title || payload.data?.title || 'Vendora';
            const body = payload.notification?.body || payload.data?.body || '';
            const data = payload.data || {};
            const orderId = data.order_id;
            const scope = new URL(self.registration.scope);
            const pathBase = scope.pathname.replace(/\/?$/, '');
            const url = orderId ? `${pathBase}/orders?highlight=${encodeURIComponent(orderId)}` : `${pathBase}/orders`;
            return self.registration.showNotification(title, {
                body,
                data: { ...data, url: scope.origin + url },
                icon: scope.origin + '/favicon.ico',
                badge: scope.origin + '/favicon.ico',
            });
        });
    })
    .catch(() => {});
