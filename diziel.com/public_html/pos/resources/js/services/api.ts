import axios from 'axios';
import { useAuthStore } from '@/stores/authStore';
import { getApiBaseUrl, publicPath } from '@/lib/publicPath';

const DEVICE_TOKEN_STORAGE_KEY = 'pos_device_token';

function createFallbackUuid(): string {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
        const random = Math.floor(Math.random() * 16);
        const value = char === 'x' ? random : (random & 0x3) | 0x8;
        return value.toString(16);
    });
}

export function getOrCreateDeviceToken(): string | null {
    if (typeof window === 'undefined') {
        return null;
    }

    const existing = window.localStorage.getItem(DEVICE_TOKEN_STORAGE_KEY);
    if (existing && existing.trim() !== '') {
        return existing;
    }

    const generated = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
        ? crypto.randomUUID()
        : createFallbackUuid();
    window.localStorage.setItem(DEVICE_TOKEN_STORAGE_KEY, generated);

    return generated;
}

export function setDeviceToken(token: string): void {
    if (typeof window === 'undefined') {
        return;
    }
    const normalized = token.trim();
    if (normalized === '') {
        return;
    }
    window.localStorage.setItem(DEVICE_TOKEN_STORAGE_KEY, normalized);
}

const api = axios.create({
    baseURL: getApiBaseUrl(),
    headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
    },
});

api.interceptors.request.use((config) => {
    const token = useAuthStore.getState().token;
    const deviceToken = getOrCreateDeviceToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    if (deviceToken) config.headers['X-Device-Token'] = deviceToken;

    // Default `Content-Type: application/json` breaks multipart uploads: the body may be
    // serialized as JSON (e.g. `logo: {}`) instead of real file bytes. Let the runtime set
    // `multipart/form-data` with a proper boundary when `data` is FormData.
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
        const h = config.headers;
        if (h && typeof (h as { delete?: (name: string) => void }).delete === 'function') {
            (h as { delete: (name: string) => void }).delete('Content-Type');
        } else if (h && typeof h === 'object') {
            delete (h as Record<string, string | undefined>)['Content-Type'];
        }
    }

    return config;
});

api.interceptors.response.use(
    (res) => res,
    (error) => {
        if (error.response?.status === 403 && error.response?.data?.code === 'device_blocked') {
            useAuthStore.getState().clearAuth();
            sessionStorage.setItem('auth_error_message', 'Your device has been blocked');
            window.location.href = publicPath('/login');
        }

        if (error.response?.status === 403 && error.response?.data?.code === 'feature_not_enabled') {
            const requestUrl = String(error.config?.url ?? '');
            const isBrandingUpdate = requestUrl.includes('/vendor/branding');
            if (! isBrandingUpdate) {
                window.location.href = publicPath('/dashboard');
            }
        }

        if (error.response?.status === 403 && error.response?.data?.code === 'vendor_account_inactive') {
            useAuthStore.getState().clearAuth();
            sessionStorage.setItem(
                'auth_error_message',
                (error.response?.data?.message as string) ?? 'This vendor account is not active.'
            );
            window.location.href = publicPath('/login');
        }

        if (error.response?.status === 401) {
            useAuthStore.getState().clearAuth();
            window.location.href = publicPath('/login');
        }

        if (error.response?.status === 402) {
            const code: string = error.response.data?.code ?? '';
            const status = code.startsWith('subscription_') ? code.slice('subscription_'.length) : 'expired';
            useAuthStore.getState().setSubscriptionStatus(status);
        }

        return Promise.reject(error);
    }
);

export default api;
