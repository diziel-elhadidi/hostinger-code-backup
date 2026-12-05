import { useEffect, Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from '@/components/shared/Sidebar';
import Topbar from '@/components/shared/Topbar';
import { TenantMoneyProvider } from '@/contexts/TenantMoneyContext';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';
import api from '@/services/api';
import OrderInAppToasts from '@/components/shared/OrderInAppToasts';
import PageViewAnalytics from '@/components/shared/PageViewAnalytics';
import PushPermissionPrompt from '@/components/shared/PushPermissionPrompt';
import PageLoader from '@/components/shared/PageLoader';
import { initFirebaseClient, isFirebaseClientConfigured } from '@/lib/firebaseClient';
import { isFcmClientConfigured, registerDevicePush } from '@/lib/fcmRegister';

export default function AppLayout() {
    const setAuth  = useAuthStore((s) => s.setAuth);
    const token    = useAuthStore((s) => s.token);
    const mobileSidebarOpen  = useUIStore((s) => s.mobileSidebarOpen);
    const closeMobileSidebar = useUIStore((s) => s.closeMobileSidebar);

    // Validate the persisted token on mount and refresh user data.
    // If the token is revoked, the 401 interceptor in api.ts clears auth and
    // redirects to /login automatically — no explicit handling needed here.
    useEffect(() => {
        if (!token) return;
        api.get('/auth/me').then((res) => {
            const { user } = res.data;
            setAuth(user, token);
        }).catch(() => {
            // 401 is handled by the api interceptor (clears auth + redirects).
            // Any other error (network, 500) should not log the user out.
        });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!isFirebaseClientConfigured()) return;
        void initFirebaseClient();
    }, []);

    useEffect(() => {
        if (!token) return;
        if (!isFcmClientConfigured()) return;
        if (typeof window === 'undefined' || !('Notification' in window)) return;
        if (Notification.permission !== 'granted') return;
        if (sessionStorage.getItem('fcm_registered_session') === '1') return;
        void registerDevicePush().then((r) => {
            if (r === 'ok') sessionStorage.setItem('fcm_registered_session', '1');
        });
    }, [token]);

    return (
        <TenantMoneyProvider>
            <div className="flex h-screen overflow-hidden bg-bg text-text transition-colors duration-200 ease-out">
                <div className="hidden md:block h-full">
                    <Sidebar />
                </div>
                {mobileSidebarOpen && (
                    <div className="fixed inset-0 z-50 flex md:hidden">
                        <button
                            type="button"
                            aria-label="Close menu"
                            className="absolute inset-0 bg-black/60"
                            onClick={closeMobileSidebar}
                        />
                        <div className="relative z-10 h-full">
                            <Sidebar mobile onClose={closeMobileSidebar} />
                        </div>
                    </div>
                )}
                <div className="flex flex-col flex-1 min-w-0">
                    <PageViewAnalytics />
                    <Topbar />
                    <OrderInAppToasts />
                    <PushPermissionPrompt />
                    <main className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 sm:px-4 sm:py-4 md:px-6 md:py-6">
                        <div className="mx-auto w-full max-w-screen-2xl">
                            <Suspense fallback={<PageLoader />}>
                                <Outlet />
                            </Suspense>
                        </div>
                    </main>
                </div>
            </div>
        </TenantMoneyProvider>
    );
}
