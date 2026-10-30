import { createContext, useContext } from 'react';
import type { ComponentType } from 'react';

export interface StorefrontVendorInfo {
    slug: string;
    name: string;
    display_name?: string;
    logo_url: string | null;
    about_title: string | null;
    about_content: string | null;
    contact_phone: string | null;
    contact_email: string | null;
    contact_address: string | null;
    primary_color: string;
    secondary_color: string;
    theme_mode: string;
    store_theme: string;
    currency: string;
    reservations_enabled?: boolean;
}

/** Page-level components each full theme must provide. */
export interface ThemeComponents {
    HomePage?: ComponentType;
    ProductsPage?: ComponentType;
    ProductDetailPage?: ComponentType;
    CategoryPage?: ComponentType;
    AboutPage?: ComponentType;
    ContactPage?: ComponentType;
    CartPage?: ComponentType;
    CheckoutPage?: ComponentType;
    OrderSuccessPage?: ComponentType;
    OrderTrackingPage?: ComponentType;
}

interface ThemeContextValue {
    vendor: StorefrontVendorInfo | null;
    theme: string;
    /** null = use default (classic) pages */
    components: ThemeComponents | null;
}

export const ThemeContext = createContext<ThemeContextValue>({
    vendor: null,
    theme: 'default',
    components: null,
});

export function useStorefrontTheme(): ThemeContextValue {
    return useContext(ThemeContext);
}
