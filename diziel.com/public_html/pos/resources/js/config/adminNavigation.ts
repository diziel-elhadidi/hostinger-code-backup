import type { LucideIcon } from 'lucide-react';
import {
    LayoutDashboard,
    Building2,
    CreditCard,
    Layers,
    Wallet,
    TrendingUp,
    BarChart3,
    ScrollText,
    Settings,
} from 'lucide-react';

/** Canonical admin panel paths — use in router, links, and tests */
export const ADMIN_NAV_ROUTES = {
    dashboard: '/admin/dashboard',
    vendors: '/admin/vendors',
    vendorCreate: '/admin/vendors/create',
    subscriptions: '/admin/subscriptions',
    plans: '/admin/plans',
    billing: '/admin/billing',
    finance: '/admin/finance',
    analytics: '/admin/analytics',
    logs: '/admin/logs',
    settings: '/admin/settings',
} as const;

/** Full-page vendor editor — use with vendor UUID */
export function adminVendorEditPath(vendorId: string): string {
    return `/admin/vendors/${vendorId}/edit`;
}

export type AdminNavRouteKey = keyof typeof ADMIN_NAV_ROUTES;

export interface AdminNavItem {
    key: AdminNavRouteKey;
    to: string;
    labelKey: string;
    icon: LucideIcon;
    /** Extra strings matched by sidebar search (lowercased) */
    keywords?: string[];
}

export interface AdminNavSection {
    id: string;
    titleKey: string;
    items: AdminNavItem[];
}

export const ADMIN_NAV_SECTIONS: AdminNavSection[] = [
    {
        id: 'overview',
        titleKey: 'adminNav.sectionOverview',
        items: [
            {
                key: 'dashboard',
                to: ADMIN_NAV_ROUTES.dashboard,
                labelKey: 'adminNav.dashboard',
                icon: LayoutDashboard,
                keywords: ['home', 'overview'],
            },
        ],
    },
    {
        id: 'tenants',
        titleKey: 'adminNav.sectionTenants',
        items: [
            {
                key: 'vendors',
                to: ADMIN_NAV_ROUTES.vendors,
                labelKey: 'adminNav.vendors',
                icon: Building2,
                keywords: ['tenants', 'organizations'],
            },
            {
                key: 'subscriptions',
                to: ADMIN_NAV_ROUTES.subscriptions,
                labelKey: 'adminNav.subscriptions',
                icon: CreditCard,
                keywords: ['plans', 'billing cycles'],
            },
            {
                key: 'plans',
                to: ADMIN_NAV_ROUTES.plans,
                labelKey: 'adminNav.plans',
                icon: Layers,
                keywords: ['pricing', 'tiers'],
            },
        ],
    },
    {
        id: 'financial',
        titleKey: 'adminNav.sectionFinancial',
        items: [
            {
                key: 'billing',
                to: ADMIN_NAV_ROUTES.billing,
                labelKey: 'adminNav.billing',
                icon: Wallet,
                keywords: ['invoices', 'payments'],
            },
            {
                key: 'finance',
                to: ADMIN_NAV_ROUTES.finance,
                labelKey: 'adminNav.finance',
                icon: TrendingUp,
                keywords: ['revenue', 'expenses', 'income', 'profit', 'ledger'],
            },
        ],
    },
    {
        id: 'insights',
        titleKey: 'adminNav.sectionInsights',
        items: [
            {
                key: 'analytics',
                to: ADMIN_NAV_ROUTES.analytics,
                labelKey: 'adminNav.analytics',
                icon: BarChart3,
                keywords: ['reports', 'metrics'],
            },
        ],
    },
    {
        id: 'system',
        titleKey: 'adminNav.sectionSystem',
        items: [
            {
                key: 'logs',
                to: ADMIN_NAV_ROUTES.logs,
                labelKey: 'adminNav.logs',
                icon: ScrollText,
                keywords: ['logs', 'audit', 'activity'],
            },
            {
                key: 'settings',
                to: ADMIN_NAV_ROUTES.settings,
                labelKey: 'adminNav.settings',
                icon: Settings,
                keywords: ['config', 'preferences'],
            },
        ],
    },
];

function itemMatchesQuery(item: AdminNavItem, q: string): boolean {
    if (!q) return true;
    const haystack = [item.labelKey, ...(item.keywords ?? [])]
        .join(' ')
        .toLowerCase();
    return haystack.includes(q);
}

/** Returns sections with only matching items; empty sections are omitted */
export function filterAdminNavSections(
    sections: AdminNavSection[],
    query: string
): AdminNavSection[] {
    const q = query.trim().toLowerCase();
    if (!q) return sections;

    return sections
        .map((section) => ({
            ...section,
            items: section.items.filter((item) => itemMatchesQuery(item, q)),
        }))
        .filter((section) => section.items.length > 0);
}
