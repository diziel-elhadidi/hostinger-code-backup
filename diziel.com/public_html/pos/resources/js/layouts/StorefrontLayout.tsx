import { useEffect, useState, Suspense, type ComponentType } from 'react';
import { Outlet, Link, useParams, useLocation, NavLink } from 'react-router-dom';
import { ShoppingCart, Store } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import storefrontApi from '@/services/storefrontApi';
import { useStorefrontCartStore } from '@/stores/storefrontCartStore';
import { StorefrontCartDrawer } from '@/pages/storefront/components/StorefrontCartDrawer';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';
import StorefrontAppearanceToggle from '@/components/storefront/StorefrontAppearanceToggle';
import { ThemeContext, type StorefrontVendorInfo, type ThemeComponents } from '@/storefront/ThemeContext';
import { loadTheme, normalizeThemeId } from '@/storefront/themeLoader';
import { hydrateThemeFromStorage } from '@/stores/themeStore';
import { useStorefrontAppearanceStore } from '@/stores/storefrontAppearanceStore';

function isLightHexColor(color: string): boolean {
    const normalized = color.trim();
    const shortHex = /^#([0-9a-fA-F]{3})$/;
    const fullHex = /^#([0-9a-fA-F]{6})$/;

    let r = 15;
    let g = 23;
    let b = 42;

    if (shortHex.test(normalized)) {
        const hex = normalized.slice(1);
        r = parseInt(hex[0] + hex[0], 16);
        g = parseInt(hex[1] + hex[1], 16);
        b = parseInt(hex[2] + hex[2], 16);
    } else if (fullHex.test(normalized)) {
        const hex = normalized.slice(1);
        r = parseInt(hex.slice(0, 2), 16);
        g = parseInt(hex.slice(2, 4), 16);
        b = parseInt(hex.slice(4, 6), 16);
    } else {
        return false;
    }

    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return luminance > 0.62;
}

export default function StorefrontLayout() {
    const { t, i18n } = useTranslation();
    const { vendorSlug } = useParams<{ vendorSlug: string }>();
    const location = useLocation();
    const itemCount = useStorefrontCartStore((s) => s.itemCount);
    const [cartOpen, setCartOpen] = useState(false);

    const storefrontMode = useStorefrontAppearanceStore((s) => s.mode);
    const applyVendorDefaultIfUnset = useStorefrontAppearanceStore((s) => s.applyVendorDefaultIfUnset);

    /** Store light/dark is separate from dashboard `dashboard-theme` (localStorage). */
    useEffect(() => {
        document.documentElement.classList.toggle('dark', storefrontMode === 'dark');
    }, [storefrontMode]);

    useEffect(() => {
        return () => {
            hydrateThemeFromStorage();
        };
    }, []);

    // ── Theme engine ──────────────────────────────────────────────────────────
    const [DynamicLayout, setDynamicLayout] = useState<ComponentType | null>(null);
    const [themeComponents, setThemeComponents] = useState<ThemeComponents | null>(null);
    const [loadedThemeName, setLoadedThemeName] = useState('');
    const [themeLoading, setThemeLoading] = useState(false);

    useEffect(() => { setCartOpen(false); }, [location.pathname]);

    const { data: vendor, isLoading: vendorLoading, isError: vendorError } = useQuery<StorefrontVendorInfo>({
        queryKey: ['storefront-vendor', vendorSlug],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}`).then((r) => r.data.data),
        enabled: !!vendorSlug,
        staleTime: 0,
        refetchOnMount: 'always',
        refetchOnWindowFocus: true,
        retry: 1,
    });

    useEffect(() => {
        if (!vendor || vendorLoading) {
            return;
        }
        applyVendorDefaultIfUnset(vendor.theme_mode);
    }, [vendor, vendorLoading, applyVendorDefaultIfUnset]);

    // Load non-default theme layout on demand, with safe fallback
    useEffect(() => {
        const theme = normalizeThemeId(vendor?.store_theme ?? 'default');

        // Already correct theme loaded
        if (theme === loadedThemeName) return;

        // Default theme: clear any previously loaded dynamic layout
        if (theme === 'default') {
            setDynamicLayout(null);
            setThemeComponents(null);
            setLoadedThemeName('default');
            setThemeLoading(false);
            return;
        }

        setThemeLoading(true);

        loadTheme(theme)
            .then((mod) => {
                setDynamicLayout(() => mod.Layout);
                setThemeComponents(mod.components);
                setLoadedThemeName(theme);
                setThemeLoading(false);
            })
            .catch(() => {
                setDynamicLayout(null);
                setThemeComponents(null);
                setLoadedThemeName('default');
                setThemeLoading(false);
            });
    }, [vendor?.store_theme]); // eslint-disable-line react-hooks/exhaustive-deps

    // Apply vendor CSS vars (light/dark follows storefront appearance store, not dashboard)
    useEffect(() => {
        if (!vendor) return;
        const root = document.documentElement;
        const isDarkMode = storefrontMode === 'dark';
        const p = vendor.primary_color;
        root.style.setProperty('--primary', p);
        root.style.setProperty('--primary-foreground', isLightHexColor(p) ? '#0b1220' : '#ffffff');
        root.style.setProperty('--primary-hover', `color-mix(in srgb, ${p} 85%, black)`);
        root.style.setProperty('--primary-light', isDarkMode
            ? `color-mix(in srgb, ${p} 28%, #0b1220)`
            : `color-mix(in srgb, ${p} 22%, white)`);
        root.style.setProperty('--primary-muted', isDarkMode
            ? `color-mix(in srgb, ${p} 20%, #0b1220)`
            : `color-mix(in srgb, ${p} 14%, white)`);
        root.style.setProperty('--primary-bg', isDarkMode
            ? `color-mix(in srgb, ${p} 16%, #0b1220)`
            : `color-mix(in srgb, ${p} 8%, white)`);
        root.style.setProperty('--primary-border', isDarkMode
            ? `color-mix(in srgb, ${p} 30%, #24324a)`
            : `color-mix(in srgb, ${p} 20%, #e2e8f0)`);
        root.style.setProperty('--sf-primary', p);
        root.style.setProperty('--sf-secondary', vendor.secondary_color);
        root.style.setProperty('--sf-primary-hover', `color-mix(in srgb, ${p} 85%, black)`);

        return () => {
            [
                '--primary', '--primary-foreground', '--primary-hover', '--primary-light',
                '--primary-muted', '--primary-bg', '--primary-border',
                '--sf-primary', '--sf-secondary', '--sf-primary-hover',
            ].forEach((v) => root.style.removeProperty(v));
        };
    }, [vendor, storefrontMode]);

    const activeTheme = normalizeThemeId(vendor?.store_theme ?? 'default');
    const contextValue = { vendor: vendor ?? null, theme: activeTheme, components: themeComponents };

    // ── While vendor data is unknown (first load), suppress any layout flash ──
    if (vendorLoading && !vendor) {
        return (
            <ThemeContext.Provider value={contextValue}>
                <div className="min-h-screen bg-bg" />
            </ThemeContext.Provider>
        );
    }

    // ── Vendor not found ──────────────────────────────────────────────────────
    if (vendorError && !vendor) {
        return (
            <ThemeContext.Provider value={contextValue}>
                <div className="min-h-screen bg-bg flex items-center justify-center">
                    <div className="text-center px-4">
                        <Store className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-40" />
                        <p className="text-lg font-semibold text-text">Store not found</p>
                        <p className="mt-1 text-sm text-muted-foreground">This store doesn't exist or is no longer available.</p>
                    </div>
                </div>
            </ThemeContext.Provider>
        );
    }

    // ── Non-default theme: delegate or suppress until loaded ─────────────────
    if (activeTheme !== 'default') {
        // Theme component is ready — delegate completely
        if (DynamicLayout && !themeLoading) {
            return (
                <ThemeContext.Provider value={contextValue}>
                    <DynamicLayout />
                    <StorefrontAppearanceToggle variant="floating" />
                </ThemeContext.Provider>
            );
        }
        // Theme is loading (or effect hasn't fired yet) — show neutral bg
        return (
            <ThemeContext.Provider value={contextValue}>
                <div className="min-h-screen bg-bg" />
            </ThemeContext.Provider>
        );
    }

    const base = `/store/${vendorSlug}`;
    const count = itemCount();
    const isCart = location.pathname.endsWith('/cart');
    const isCheckout = location.pathname.endsWith('/checkout');
    const brandName = vendor?.display_name ?? vendor?.name ?? 'Store';
    const isRtl = i18n.dir() === 'rtl';

    const NAV_LINKS = [
        { to: base, label: t('storefront.nav.home'), end: true },
        { to: `${base}/products`, label: t('storefront.nav.products'), end: false },
        ...(vendor?.reservations_enabled ? [{ to: `${base}/reservations`, label: t('storefront.nav.bookTable'), end: false }] : []),
        { to: `${base}/about`, label: t('storefront.nav.about'), end: false },
        { to: `${base}/contact`, label: t('storefront.nav.contact'), end: false },
    ];

    // ── Default layout ────────────────────────────────────────────────────────
    return (
        <ThemeContext.Provider value={contextValue}>
            <div className="min-h-screen bg-bg flex flex-col">

                {/* ── Sticky header ──────────────────────────────────────────── */}
                <header className="sticky top-0 z-40 border-b border-primary-border bg-card/90 backdrop-blur-md shadow-sm">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">

                        <Link
                            to={base}
                            className="flex min-w-0 max-w-[min(100%,18rem)] items-center gap-3 shrink-0 rounded-xl transition-opacity duration-200 hover:opacity-95 sm:max-w-[min(100%,22rem)]"
                        >
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-primary-border bg-bg shadow-sm ring-1 ring-black/[0.04]">
                                {vendor?.logo_url ? (
                                    <img
                                        src={vendor.logo_url}
                                        alt=""
                                        className="max-h-9 max-w-[2.75rem] object-contain"
                                    />
                                ) : (
                                    <Store className="h-5 w-5 text-primary" aria-hidden />
                                )}
                            </div>
                            <span className="truncate text-base font-bold tracking-tight text-text">
                                {brandName}
                            </span>
                        </Link>

                        <nav className="hidden sm:flex items-center gap-0.5">
                            {NAV_LINKS.map(({ to, label, end }) => (
                                <NavLink
                                    key={to}
                                    to={to}
                                    end={end}
                                    className={({ isActive }) =>
                                        `relative px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                                            isActive
                                                ? 'text-primary bg-primary-bg'
                                                : 'text-muted-foreground hover:text-text hover:bg-primary-bg'
                                        }`
                                    }
                                >
                                    {label}
                                </NavLink>
                            ))}
                        </nav>

                        <div className="flex items-center gap-2">
                            <StorefrontAppearanceToggle variant="header" />
                            <LanguageSwitcher />
                            <button
                                type="button"
                                onClick={() => setCartOpen(true)}
                                className="relative flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-all duration-200 hover:bg-primary-hover hover:shadow-md active:scale-95"
                            >
                                <ShoppingCart className="h-4 w-4" />
                                <span className="hidden sm:inline">{t('storefront.cart')}</span>
                                {count > 0 && (
                                    <span className={`absolute -top-2 flex h-5 w-5 items-center justify-center rounded-full border-2 border-card bg-primary text-[10px] font-bold text-primary-foreground shadow-sm ${isRtl ? '-left-2' : '-right-2'}`}>
                                        {count > 9 ? '9+' : count}
                                    </span>
                                )}
                            </button>
                        </div>
                    </div>
                </header>

                {/* ── Page content ───────────────────────────────────────────── */}
                <main className="flex-1 pb-24 sm:pb-0">
                    <Suspense fallback={null}>
                        <Outlet context={{ vendor, vendorSlug }} />
                    </Suspense>
                </main>

                {/* ── Footer ────────────────────────────────────────────────── */}
                <footer className="border-t border-primary-border bg-card">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
                        <div className="grid grid-cols-1 gap-10 sm:grid-cols-3">
                            <div>
                                <div className="mb-3 flex items-center gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-primary-border bg-bg">
                                        {vendor?.logo_url ? (
                                            <img src={vendor.logo_url} alt="" className="max-h-8 max-w-8 object-contain" />
                                        ) : (
                                            <Store className="h-4 w-4 text-primary" aria-hidden />
                                        )}
                                    </div>
                                    <p className="font-bold text-text">{brandName}</p>
                                </div>
                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    {t('storefront.footer.description')}
                                </p>
                            </div>

                            <div>
                                <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-muted-foreground">{t('storefront.footer.navigation')}</p>
                                <div className="flex flex-col gap-2.5">
                                    {NAV_LINKS.map(({ to, label }) => (
                                        <Link key={to} to={to} className="text-sm text-muted-foreground transition-colors hover:text-text">
                                            {label}
                                        </Link>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-muted-foreground">{t('storefront.footer.contact')}</p>
                                <div className="flex flex-col gap-2 text-sm text-muted-foreground">
                                    {vendor?.contact_phone && <p>{vendor.contact_phone}</p>}
                                    {vendor?.contact_email && <p>{vendor.contact_email}</p>}
                                    {vendor?.contact_address && (
                                        <p className="leading-relaxed">{vendor.contact_address}</p>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="mt-10 border-t border-primary-border pt-6 text-center text-xs text-muted-foreground">
                            © {new Date().getFullYear()} {t('storefront.footer.rights', { brand: brandName })}
                        </div>
                    </div>
                </footer>

                {/* ── Mobile sticky cart bar ─────────────────────────────────── */}
                {!isCart && !isCheckout && count > 0 && (
                    <div className="fixed bottom-0 left-0 right-0 z-50 p-3 sm:hidden">
                        <button
                            type="button"
                            onClick={() => setCartOpen(true)}
                            className="flex items-center justify-between w-full rounded-2xl bg-primary px-5 py-3.5 text-sm font-bold text-primary-foreground shadow-2xl transition-all duration-200 active:scale-[0.98]"
                        >
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-foreground/20 text-xs font-bold">
                                {count}
                            </span>
                            <span>{t('storefront.viewCart')}</span>
                            <ShoppingCart className="h-4 w-4" />
                        </button>
                    </div>
                )}

                <StorefrontCartDrawer
                    isOpen={cartOpen}
                    onClose={() => setCartOpen(false)}
                    vendorSlug={vendorSlug ?? ''}
                    currency={vendor?.currency ?? 'USD'}
                />
            </div>
        </ThemeContext.Provider>
    );
}
