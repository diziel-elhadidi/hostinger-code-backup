import axios from 'axios';
import { useAuthStore } from '@/stores/authStore';
import { getAdminApiBaseUrl, publicPath } from '@/lib/publicPath';

const adminApi = axios.create({
    baseURL: getAdminApiBaseUrl(),
    headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
    },
});

adminApi.interceptors.request.use((config) => {
    const token = useAuthStore.getState().adminToken;
    if (token) config.headers.Authorization = `Bearer ${token}`;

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

adminApi.interceptors.response.use(
    (res) => res,
    (error) => {
        if (error.response?.status === 401) {
            useAuthStore.getState().clearAdminAuth();
            window.location.href = publicPath('/admin/login');
        }
        return Promise.reject(error);
    }
);

export default adminApi;
