import { useEffect, Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { TenantMoneyProvider } from '@/contexts/TenantMoneyContext';
import { useAuthStore } from '@/stores/authStore';
import api from '@/services/api';

// Full-screen layout for POS terminal — no sidebar, no topbar
export default function PosLayout() {
    const setAuth = useAuthStore((s) => s.setAuth);
    const token   = useAuthStore((s) => s.token);

    useEffect(() => {
        if (!token) return;
        api.get('/auth/me')
            .then((res) => {
                const { user } = res.data;
                setAuth(user, token);
            })
            .catch(() => {
                /* 401 handled by api interceptor */
            });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <TenantMoneyProvider>
            <div className="pos-classic dark flex h-screen min-h-0 overflow-hidden overflow-x-hidden bg-bg text-text">
                <Suspense fallback={null}>
                    <Outlet />
                </Suspense>
            </div>
        </TenantMoneyProvider>
    );
}
