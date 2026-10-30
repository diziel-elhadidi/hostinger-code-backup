import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported, logEvent, type Analytics } from 'firebase/analytics';

let app: FirebaseApp | null = null;
let analytics: Analytics | null = null;
let initPromise: Promise<void> | null = null;

function readEnv(key: string): string | undefined {
    const v = (import.meta as { env?: Record<string, string | undefined> }).env?.[key];
    return v && String(v).trim() !== '' ? String(v) : undefined;
}

export function getFirebaseApp(): FirebaseApp | null {
    if (getApps().length === 0) {
        return null;
    }

    return getApp();
}

export function isFirebaseClientConfigured(): boolean {
    return Boolean(readEnv('VITE_FIREBASE_API_KEY') && readEnv('VITE_FIREBASE_APP_ID'));
}

export function initFirebaseClient(): Promise<void> {
    if (initPromise) return initPromise;

    initPromise = (async () => {
        const apiKey = readEnv('VITE_FIREBASE_API_KEY');
        const appId  = readEnv('VITE_FIREBASE_APP_ID');
        if (!apiKey || !appId || getApps().length > 0) {
            return;
        }

        app = initializeApp({
            apiKey,
            appId,
            authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN'),
            projectId:  readEnv('VITE_FIREBASE_PROJECT_ID'),
            storageBucket: readEnv('VITE_FIREBASE_STORAGE_BUCKET'),
            messagingSenderId: readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID'),
            measurementId: readEnv('VITE_FIREBASE_MEASUREMENT_ID'),
        });

        if (await isSupported()) {
            analytics = getAnalytics(app);
        }
    })();

    return initPromise;
}

export function trackClientEventDeferred(name: string, params?: Record<string, string | number | undefined>): void {
    if (!isFirebaseClientConfigured()) return;
    void initFirebaseClient().then(() => trackClientEvent(name, params));
}

export function trackClientEvent(name: string, params?: Record<string, string | number | undefined>): void {
    if (!analytics) return;
    const clean: Record<string, string> = {};
    if (params) {
        for (const [k, v] of Object.entries(params)) {
            if (v === undefined || v === null) continue;
            clean[k] = typeof v === 'number' ? String(v) : v;
        }
    }
    logEvent(analytics, name, clean);
}
