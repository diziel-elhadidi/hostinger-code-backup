import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import api from '@/services/api';
import { getFirebaseApp, initFirebaseClient, isFirebaseClientConfigured } from '@/lib/firebaseClient';
import { useNotifyToastStore } from '@/stores/notifyToastStore';

function readEnv(key: string): string | undefined {
    const v = (import.meta as { env?: Record<string, string | undefined> }).env?.[key];
    return v && String(v).trim() !== '' ? String(v) : undefined;
}

export function isFcmClientConfigured(): boolean {
    return Boolean(isFirebaseClientConfigured() && readEnv('VITE_FIREBASE_VAPID_KEY'));
}

let lastRegisteredToken: string | null = null;
let foregroundHandlerBound = false;

function appBasePath(): string {
    const b = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

    return b === '' ? '/' : `${b}/`;
}

/**
 * Registers the FCM service worker, requests permission, saves token, subscribes to foreground messages.
 */
export async function registerDevicePush(): Promise<'ok' | 'skipped' | 'denied' | 'error'> {
    if (!isFcmClientConfigured()) return 'skipped';
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('Notification' in window)) {
        return 'skipped';
    }

    const vapidKey = readEnv('VITE_FIREBASE_VAPID_KEY');
    if (!vapidKey) return 'skipped';

    const perm = Notification.permission;
    if (perm === 'denied') return 'denied';
    if (perm !== 'granted') return 'denied';

    try {
        await initFirebaseClient();
        const app = getFirebaseApp();
        if (!app) return 'skipped';

        const supported = await isSupported().catch(() => false);
        if (!supported) return 'skipped';

        const messaging = getMessaging(app);

        const base = appBasePath();
        const reg = await navigator.serviceWorker.register(`${base}firebase-messaging-sw.js`, { scope: base });
        await reg.update();

        const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: reg });
        if (!token) return 'error';

        if (lastRegisteredToken !== token) {
            await api.post('/device-token', { token, platform: 'web' });
            lastRegisteredToken = token;
        }

        if (!foregroundHandlerBound) {
            foregroundHandlerBound = true;
            onMessage(messaging, (payload) => {
                const title = payload.notification?.title ?? 'Update';
                const body = payload.notification?.body ?? '';
                const data = (payload.data ?? {}) as Record<string, string>;
                const orderId = data.order_id;
                const msg = body ? `${title}: ${body}` : title;
                useNotifyToastStore.getState().push({
                    message: msg,
                    orderId: orderId || undefined,
                });
            });
        }

        return 'ok';
    } catch {
        return 'error';
    }
}

export async function unregisterDevicePush(): Promise<void> {
    if (!lastRegisteredToken) return;
    try {
        await api.delete('/device-token', { data: { token: lastRegisteredToken } });
    } catch {
        /* ignore */
    }
    lastRegisteredToken = null;
    foregroundHandlerBound = false;
}
