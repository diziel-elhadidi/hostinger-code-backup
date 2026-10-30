import { useState, useRef, useEffect } from 'react';
import { Menu, LogOut, ChevronDown, Palette, Moon, Sun } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '@/services/api';
import { cn } from '@/lib/utils';
import NotificationBell from '@/components/shared/NotificationBell';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';
import ThemePickerModal from '@/components/shared/ThemePickerModal';
import { useThemeStore } from '@/stores/themeStore';
import { useVendorBrandingStore } from '@/stores/vendorBrandingStore';
import BrandLogoMark from '@/components/shared/BrandLogoMark';

// Maps route → i18n key under "topbar.*"
const ROUTE_LABEL_KEYS: Record<string, string> = {
    '/dashboard':     'topbar.dashboard',
    '/pos':           'topbar.pos',
    '/orders':        'topbar.orders',
    '/products':      'topbar.products',
    '/categories':    'topbar.categories',
    '/inventory':     'topbar.inventory',
    '/customers':     'topbar.customers',
    '/notifications': 'topbar.notifications',
};

export default function Topbar() {
    const openMobileSidebar = useUIStore((s) => s.openMobileSidebar);
    const user              = useAuthStore((s) => s.user);
    const clearAuth         = useAuthStore((s) => s.clearAuth);
    const { pathname }            = useLocation();
    const navigate                = useNavigate();
    const { t }                   = useTranslation();
    const [menuOpen, setMenuOpen] = useState(false);
    const [themeModalOpen, setThemeModalOpen] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const mode = useThemeStore((s) => s.mode);
    const toggleMode = useThemeStore((s) => s.toggleMode);
    const vendorLogoUrl = useVendorBrandingStore((s) => s.logo_url);
    const vendorName = useVendorBrandingStore((s) => s.vendor_name);

    const labelKey = ROUTE_LABEL_KEYS[pathname];
    const label    = labelKey ? t(labelKey) : '';

    // Close menu on outside click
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
        setLoggingOut(true);
        try {
            await api.post('/auth/logout');
        } catch {
            // Logout regardless of network errors
        } finally {
            clearAuth();
            navigate('/login', { replace: true });
        }
    };

    const initials = user?.name
        ? user.name.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase()
        : '?';

    return (
        <>
        <header className="h-14 border-b border-primary-border/40 flex items-center justify-between px-4 bg-card shrink-0 shadow-[0_1px_0_0_color-mix(in_oklch,var(--foreground)_5%,transparent)] dark:shadow-[0_1px_0_0_oklch(1_0_0_/_5%)]">
            <div className="flex min-w-0 items-center gap-3">
                {/* Mobile sidebar toggle */}
                <button
                    onClick={openMobileSidebar}
                    className="md:hidden rounded-md p-1.5 text-muted-foreground hover:text-text hover:bg-muted transition-colors"
                    aria-label={t('common.toggleMenu')}
                >
                    <Menu className="w-4 h-4" />
                </button>
                <div className="hidden h-9 shrink-0 items-center rounded-lg bg-muted/60 px-2 sm:flex">
                    <BrandLogoMark
                        logoUrl={vendorLogoUrl}
                        useStaticFallback
                        vendorName={vendorName}
                        size="sm"
                        letter="P"
                        imgClassName="max-h-7"
                    />
                </div>
                <h1 className="truncate text-sm font-semibold text-text">{label}</h1>
            </div>

            <div className="flex items-center gap-1">
                <button
                    type="button"
                    onClick={() => toggleMode()}
                    className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-text"
                    aria-label={mode === 'dark' ? t('topbar.theme.switchToLight') : t('topbar.theme.switchToDark')}
                    title={mode === 'dark' ? t('topbar.theme.switchToLight') : t('topbar.theme.switchToDark')}
                >
                    {mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
                <button
                    type="button"
                    onClick={() => setThemeModalOpen(true)}
                    className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-text"
                    aria-label={t('topbar.theme.openPicker')}
                    title={t('topbar.theme.openPicker')}
                >
                    <Palette className="h-4 w-4" />
                </button>
                <LanguageSwitcher />
                <NotificationBell />

                {/* User menu */}
                <div ref={menuRef} className="relative ms-1">
                    <button
                        onClick={() => setMenuOpen(v => !v)}
                        className={cn(
                            'flex items-center gap-2 h-8 ps-1.5 pe-2 rounded-lg text-sm transition-colors',
                            menuOpen ? 'bg-muted' : 'hover:bg-muted'
                        )}
                    >
                        {/* Avatar */}
                        <div className="w-6 h-6 rounded-full bg-primary-bg text-primary text-xs font-semibold flex items-center justify-center select-none">
                            {initials}
                        </div>
                        <span className="hidden sm:block text-sm font-medium max-w-32 truncate">
                            {user?.name ?? t('common.user')}
                        </span>
                        <ChevronDown size={13} className={cn('text-muted-foreground transition-transform', menuOpen && 'rotate-180')} />
                    </button>

                    {/* Dropdown */}
                    {menuOpen && (
                        <div className="absolute end-0 top-full mt-1.5 w-56 max-w-[90vw] bg-popover rounded-xl shadow-lg z-50 py-1 overflow-hidden">
                            {/* User info */}
                            <div className="px-3 py-2.5 bg-muted/40 mx-1 mb-0.5 rounded-lg">
                                <p className="text-sm font-medium truncate">{user?.name}</p>
                                <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                            </div>

                            {/* Actions */}
                            <button
                                onClick={handleLogout}
                                disabled={loggingOut}
                                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-destructive hover:bg-muted transition-colors disabled:opacity-50 mt-0.5"
                            >
                                <LogOut size={14} />
                                {loggingOut ? t('common.signingOut') : t('common.signOut')}
                            </button>
                        </div>
                    )}
                </div>
            </div>

        </header>
        <ThemePickerModal open={themeModalOpen} onClose={() => setThemeModalOpen(false)} />
        </>
    );
}
