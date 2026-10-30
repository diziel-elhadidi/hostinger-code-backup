import { useEffect, useState } from 'react';
import { Outlet, Link, useParams, useLocation, NavLink } from 'react-router-dom';
import { ShoppingCart, Store, Menu, X } from 'lucide-react';
import { useStorefrontCartStore } from '@/stores/storefrontCartStore';
import { StorefrontCartDrawer } from '@/pages/storefront/components/StorefrontCartDrawer';
import { useStorefrontTheme } from '@/storefront/ThemeContext';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';
import './ThemeStyles.css';

export default function UomoThemeLayout() {
    const { vendorSlug } = useParams<{ vendorSlug: string }>();
    const location = useLocation();
    const { vendor, theme } = useStorefrontTheme();
    const itemCount = useStorefrontCartStore((s) => s.itemCount);
    const [cartOpen, setCartOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);

    useEffect(() => { setCartOpen(false); setMobileOpen(false); }, [location.pathname]);

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 48);
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    const base = `/store/${vendorSlug}`;
    const count = itemCount();
    const brandName = vendor?.display_name ?? vendor?.name ?? 'Store';
    const isCart = location.pathname.endsWith('/cart');
    const isCheckout = location.pathname.endsWith('/checkout');

    const LEFT_NAV = [
        { to: base, label: 'Home', end: true },
        { to: `${base}/products`, label: 'Shop', end: false },
    ];
    const RIGHT_NAV = [
        { to: `${base}/about`, label: 'About', end: false },
        { to: `${base}/contact`, label: 'Contact', end: false },
    ];
    const ALL_NAV = [...LEFT_NAV, ...RIGHT_NAV];
    const variantMatch = theme.match(/^uomo-home-(\d+)$/);
    const variantLabel = variantMatch ? `Home ${variantMatch[1]}` : null;

    const navLinkClass = ({ isActive }: { isActive: boolean }) =>
        `uomo-header-nav relative pb-0.5 transition-colors duration-200 ${
            isActive
                ? 'text-primary after:absolute after:bottom-0 after:left-0 after:right-0 after:h-px after:bg-primary'
                : 'text-muted-foreground hover:text-text'
        }`;

    return (
        <div className="uomo-theme min-h-screen bg-bg flex flex-col">

            {/* ── Announcement bar ─────────────────────────────────────────── */}
            <div className="bg-primary text-primary-foreground text-center py-2 text-xs font-medium tracking-widest uppercase">
                {variantLabel ? `Uomo ${variantLabel} · Free shipping on all orders` : 'Free shipping on all orders'}
            </div>

            {/* ── Header ───────────────────────────────────────────────────── */}
            <header
                className={`sticky top-0 z-40 transition-all duration-300 ${
                    scrolled
                        ? 'bg-card/96 backdrop-blur-md border-b border-primary-border shadow-[0_1px_0_0_var(--tw-shadow-color)] shadow-primary-border/30'
                        : 'bg-bg border-b border-primary-border/50'
                }`}
            >
                <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 grid grid-cols-3 items-center gap-4">

                    {/* Left nav — desktop */}
                    <nav className="hidden md:flex items-center gap-8 uomo-header-nav">
                        {LEFT_NAV.map(({ to, label, end }) => (
                            <NavLink key={to} to={to} end={end} className={navLinkClass}>
                                {label}
                            </NavLink>
                        ))}
                    </nav>

                    {/* Mobile hamburger */}
                    <button
                        className="md:hidden p-1.5 text-text"
                        onClick={() => setMobileOpen((v) => !v)}
                        aria-label="Menu"
                    >
                        {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                    </button>

                    {/* Center brand */}
                    <Link
                        to={base}
                        className="flex justify-center items-center"
                    >
                        {vendor?.logo_url ? (
                            <img
                                src={vendor.logo_url}
                                alt={brandName}
                                className="h-9 w-auto max-w-[9rem] object-contain"
                            />
                        ) : (
                            <span className="uomo-brand text-base text-text leading-none tracking-[0.2em]">
                                {brandName}
                            </span>
                        )}
                    </Link>

                    {/* Right nav + actions */}
                    <div className="flex items-center justify-end gap-6">
                        <nav className="hidden md:flex items-center gap-8 uomo-header-nav">
                            {RIGHT_NAV.map(({ to, label, end }) => (
                                <NavLink key={to} to={to} end={end} className={navLinkClass}>
                                    {label}
                                </NavLink>
                            ))}
                        </nav>
                        <LanguageSwitcher />
                        <button
                            type="button"
                            onClick={() => setCartOpen(true)}
                            className="relative p-1.5 text-text hover:text-primary transition-colors duration-200"
                            aria-label={`Cart (${count})`}
                        >
                            <ShoppingCart className="h-[1.125rem] w-[1.125rem]" />
                            {count > 0 && (
                                <span className="absolute -top-1 -right-1 flex h-[1.1rem] w-[1.1rem] items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground">
                                    {count > 9 ? '9+' : count}
                                </span>
                            )}
                        </button>
                    </div>
                </div>

                {/* Mobile nav drawer */}
                {mobileOpen && (
                    <div className="md:hidden border-t border-primary-border bg-card px-6 py-5 flex flex-col gap-4">
                        {ALL_NAV.map(({ to, label, end }) => (
                            <NavLink
                                key={to}
                                to={to}
                                end={end}
                                className={({ isActive }) =>
                                    `uomo-section-label transition-colors ${
                                        isActive ? 'text-primary' : 'text-muted-foreground'
                                    }`
                                }
                            >
                                {label}
                            </NavLink>
                        ))}
                    </div>
                )}
            </header>

            {/* ── Page content ──────────────────────────────────────────────── */}
            <main className="flex-1 pb-20 sm:pb-0">
                <Outlet context={{ vendor, vendorSlug }} />
            </main>

            {/* ── Footer ────────────────────────────────────────────────────── */}
            <footer className="mt-24 border-t border-primary-border bg-card">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-10">

                    {/* Brand mark */}
                    <div className="mb-12 flex justify-center items-center">
                        {vendor?.logo_url ? (
                            <img
                                src={vendor.logo_url}
                                alt={brandName}
                                className="h-12 w-auto max-w-[12rem] object-contain opacity-70"
                            />
                        ) : (
                            <span className="uomo-brand text-2xl text-muted-foreground">
                                {brandName}
                            </span>
                        )}
                    </div>

                    <div className="border-t border-primary-border pt-10 grid grid-cols-2 gap-8 md:grid-cols-4">
                        <div>
                            <p className="uomo-section-label mb-5 text-muted-foreground">Shop</p>
                            <div className="flex flex-col gap-3">
                                <Link to={`${base}/products`} className="text-sm text-muted-foreground hover:text-text transition-colors">All Products</Link>
                            </div>
                        </div>
                        <div>
                            <p className="uomo-section-label mb-5 text-muted-foreground">Company</p>
                            <div className="flex flex-col gap-3">
                                <Link to={`${base}/about`} className="text-sm text-muted-foreground hover:text-text transition-colors">About</Link>
                                <Link to={`${base}/contact`} className="text-sm text-muted-foreground hover:text-text transition-colors">Contact</Link>
                            </div>
                        </div>
                        <div className="col-span-2">
                            {(vendor?.contact_phone || vendor?.contact_email || vendor?.contact_address) && (
                                <>
                                    <p className="uomo-section-label mb-5 text-muted-foreground">Get in Touch</p>
                                    <div className="flex flex-col gap-2.5 text-sm text-muted-foreground">
                                        {vendor?.contact_phone && <p>{vendor.contact_phone}</p>}
                                        {vendor?.contact_email && <p>{vendor.contact_email}</p>}
                                        {vendor?.contact_address && <p className="leading-relaxed">{vendor.contact_address}</p>}
                                    </div>
                                </>
                            )}
                            {!vendor?.contact_phone && !vendor?.contact_email && !vendor?.contact_address && (
                                <div className="flex items-center gap-3 text-muted-foreground">
                                    <Store className="h-4 w-4 opacity-40" />
                                    <span className="text-sm">{brandName}</span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="mt-10 pt-6 border-t border-primary-border flex flex-col sm:flex-row items-center justify-between gap-3">
                        <p className="text-xs text-muted-foreground">
                            © {new Date().getFullYear()} {brandName}. All rights reserved.
                        </p>
                        <p className="text-xs text-muted-foreground/50 uomo-section-label">Uomo Theme</p>
                    </div>
                </div>
            </footer>

            {/* ── Mobile sticky cart bar ─────────────────────────────────── */}
            {!isCart && !isCheckout && count > 0 && (
                <div className="fixed bottom-0 left-0 right-0 z-50 p-3 sm:hidden">
                    <button
                        type="button"
                        onClick={() => setCartOpen(true)}
                        className="flex items-center justify-between w-full bg-text text-bg px-5 py-3.5 text-sm font-bold shadow-2xl"
                    >
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-bg/20 text-xs font-bold">
                            {count}
                        </span>
                        <span className="uomo-section-label">View Cart</span>
                        <ShoppingCart className="h-4 w-4" />
                    </button>
                </div>
            )}

            {/* ── Cart Drawer ────────────────────────────────────────────── */}
            <StorefrontCartDrawer
                isOpen={cartOpen}
                onClose={() => setCartOpen(false)}
                vendorSlug={vendorSlug ?? ''}
                currency={vendor?.currency ?? 'USD'}
            />
        </div>
    );
}
