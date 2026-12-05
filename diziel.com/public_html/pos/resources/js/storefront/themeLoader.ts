import type { ComponentType } from 'react';
import type { ThemeComponents } from './ThemeContext';

type ThemeKey = 'default' | 'uomo';

export interface FullThemeModule {
    /** Layout component (header + footer shell). null = use the built-in default layout. */
    Layout: ComponentType | null;
    /** Full-page components. null = use the built-in default pages. */
    components: ThemeComponents | null;
}

const UOMO_VARIANT_PREFIX = 'uomo-home-';

export function normalizeThemeId(theme: string): string {
    const normalized = String(theme ?? '').trim();
    if (!normalized) return 'default';
    if (normalized === 'default' || normalized === 'uomo') return normalized;

    const uomoVariant = normalized.match(/^uomo-home-(\d+)$/);
    if (uomoVariant) return `${UOMO_VARIANT_PREFIX}${uomoVariant[1]}`;

    const uomoPath = normalized.match(/^uomo\/home-(\d+)\/?$/);
    if (uomoPath) return `${UOMO_VARIANT_PREFIX}${uomoPath[1]}`;

    const plainHome = normalized.match(/^home-(\d+)$/);
    if (plainHome) return `${UOMO_VARIANT_PREFIX}${plainHome[1]}`;

    return normalized;
}

function resolveThemeKey(theme: string): ThemeKey {
    const normalized = normalizeThemeId(theme);
    if (normalized === 'uomo' || normalized.startsWith(UOMO_VARIANT_PREFIX)) return 'uomo';
    return 'default';
}

function isThemeSupported(themeId: string): boolean {
    const normalized = normalizeThemeId(themeId);
    if (normalized === 'default' || normalized === 'uomo') return true;
    return /^uomo-home-\d+$/.test(normalized);
}

const moduleCache = new Map<ThemeKey, FullThemeModule>();

export async function loadTheme(theme: string): Promise<FullThemeModule> {
    const key = resolveThemeKey(theme);

    if (moduleCache.has(key)) return moduleCache.get(key)!;

    if (key === 'default') {
        const result: FullThemeModule = { Layout: null, components: null };
        moduleCache.set(key, result);
        return result;
    }

    // uomo (and all uomo-home-N variants share the same module)
    try {
        const mod = await import('./themes/uomo/index');
        const result: FullThemeModule = {
            Layout: mod.Layout,
            components: {
                HomePage: mod.HomePage,
                ProductsPage: mod.ProductsPage,
                ProductDetailPage: mod.ProductDetailPage,
                CategoryPage: mod.CategoryPage,
                AboutPage: mod.AboutPage,
                ContactPage: mod.ContactPage,
                CartPage: mod.CartPage,
                CheckoutPage: mod.CheckoutPage,
                OrderSuccessPage: mod.OrderSuccessPage,
                OrderTrackingPage: mod.OrderTrackingPage,
            },
        };
        moduleCache.set(key, result);
        return result;
    } catch {
        const result: FullThemeModule = { Layout: null, components: null };
        moduleCache.set(key, result);
        return result;
    }
}

export function isThemeLoadable(themeId: string): boolean {
    return isThemeSupported(themeId);
}
