import { useState, useRef, useEffect, Suspense } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import PageLoader from '@/components/shared/PageLoader';
import { ChevronDown, LogOut, Shield, Menu, Palette, Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import adminApi from '@/services/adminApi';
import AdminSidebar from '@/components/admin/AdminSidebar';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';
import ThemePickerModal from '@/components/shared/ThemePickerModal';
import { useThemeStore } from '@/stores/themeStore';

function AdminTopbar() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const adminUser      = useAuthStore((s) => s.adminUser);
    const clearAdminAuth = useAuthStore((s) => s.clearAdminAuth);
    const [menuOpen, setMenuOpen] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [themeModalOpen, setThemeModalOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const mode = useThemeStore((s) => s.mode);
    const toggleMode = useThemeStore((s) => s.toggleMode);

    useEffect(() => {
        if (!menuOpen) return;
        const h = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', h);
        return () => document.removeEventListener('mousedown', h);
    }, [menuOpen]);

    const handleLogout = async () => {
        try {
            await adminApi.post('/auth/logout');
        } catch {}
        clearAdminAuth();
        navigate('/admin/login', { replace: true });
    };

    return (
        <>
            <header className="h-14 border-b border-primary-border flex items-center justify-between px-3 sm:px-4 bg-bg shrink-0">
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={() => setMobileOpen(true)}
                        className="md:hidden p-1.5 rounded-md text-muted-foreground hover:text-text hover:bg-muted transition-colors"
                        aria-label={t('admin.common.openMenu')}
                    >
                        <Menu size={16} />
                    </button>
                    <div className="flex items-center gap-2">
                        <Shield size={14} className="text-primary" />
                        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                            {t('admin.common.admin')}
                        </span>
                    </div>
                </div>

                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={() => toggleMode()}
                        className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-text"
                        aria-label={mode === 'dark' ? t('topbar.theme.switchToLight') : t('topbar.theme.switchToDark')}
                        title={mode === 'dark' ? t('topbar.theme.switchToLight') : t('topbar.theme.switchToDark')}
                    >
                        {mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                    </button>
                    <button
                        type="button"
                        onClick={() => setThemeModalOpen(true)}
                        className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-text"
                        aria-label={t('topbar.theme.openPicker')}
                        title={t('topbar.theme.openPicker')}
                    >
                        <Palette className="h-4 w-4" />
                    </button>
                    <LanguageSwitcher />
                    <div ref={menuRef} className="relative">
                        <button
                            type="button"
                            onClick={() => setMenuOpen((v) => !v)}
                            className={cn(
                                'flex items-center gap-2 h-8 px-2 rounded-lg text-sm transition-colors',
                                menuOpen ? 'bg-accent' : 'hover:bg-accent'
                            )}
                        >
                            <div className="w-6 h-6 rounded-full bg-primary-bg text-primary text-xs font-semibold flex items-center justify-center">
                                {adminUser?.name?.[0]?.toUpperCase() ?? 'A'}
                            </div>
                            <span className="hidden sm:block font-medium text-sm max-w-32 truncate">
                                {adminUser?.name ?? t('admin.common.admin')}
                            </span>
                            <ChevronDown
                                size={13}
                                className={cn(
                                    'text-muted-foreground transition-transform',
                                    menuOpen && 'rotate-180'
                                )}
                            />
                        </button>
    
                        {menuOpen && (
                            <div className="absolute end-0 top-full mt-1.5 w-56 max-w-[90vw] bg-popover border border-primary-border rounded-xl shadow-lg z-50 py-1 overflow-hidden">
                                <div className="px-3 py-2.5 border-b border-primary-border">
                                    <p className="text-sm font-medium truncate">{adminUser?.name}</p>
                                    <p className="text-xs text-muted-foreground truncate">
                                        {adminUser?.email}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleLogout}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-destructive hover:bg-muted transition-colors"
                                >
                                    <LogOut size={14} />
                                    {t('common.signOut')}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </header>

            <ThemePickerModal open={themeModalOpen} onClose={() => setThemeModalOpen(false)} />

            {mobileOpen && (
                <div className="fixed inset-0 z-50 flex md:hidden">
                    <div
                        className="absolute inset-0 bg-black/60"
                        onClick={() => setMobileOpen(false)}
                        aria-hidden
                    />
                    <div className="relative z-10 h-full">
                        <AdminSidebar mobile onClose={() => setMobileOpen(false)} />
                    </div>
                </div>
            )}
        </>
    );
}

export default function AdminLayout() {
    return (
        <div className="flex h-screen overflow-hidden bg-bg text-text transition-colors duration-200 ease-out">
            <div className="hidden md:block">
                <AdminSidebar />
            </div>
            <div className="flex flex-col flex-1 min-w-0">
                <AdminTopbar />
                <main className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 sm:px-4 sm:py-4 md:px-6 md:py-6">
                    <div className="mx-auto w-full max-w-screen-2xl">
                        <Suspense fallback={<PageLoader />}>
                            <Outlet />
                        </Suspense>
                    </div>
                </main>
            </div>
        </div>
    );
}
