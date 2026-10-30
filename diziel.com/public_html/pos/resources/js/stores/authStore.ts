import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { clearVendorInlineTheme } from '@/lib/vendorThemeCss';
import { useVendorBrandingStore } from '@/stores/vendorBrandingStore';
import { queryClient } from '@/lib/queryClient';

export interface RoleSummary {
    id: string;
    name: string;
    is_protected?: boolean;
    is_owner?: boolean;
}

interface User {
    id: string;
    name: string;
    email: string;
    vendor_id: string;
    permissions: string[];
    /** Permissions assigned directly to the user (additive, on top of role permissions). */
    direct_permissions?: string[];
    /** Role objects (id + name) returned by /auth/me. */
    role_objects?: RoleSummary[];
    /** Legacy: role names only — kept for any older callers. */
    roles?: string[];
    features?: string[];
    is_super_admin?: boolean;
    subscription_status: string | null;
    /** ISO 4217 from vendor (e.g. ILS, USD); defaults applied in formatters if missing. */
    currency?: string;
    /** Whether the vendor has reservations/bookings enabled. */
    reservations_enabled?: boolean;
}

interface AdminUser {
    id: string;
    name: string;
    email: string;
    is_super_admin: true;
}

/**
 * Legacy permission aliases. Mirrors the backend `config/permissions.php`
 * "aliases" map so the UI grants/visibility logic matches the server's
 * permission resolution.
 *
 * If a user has a key on the LEFT, they implicitly have every key on the RIGHT.
 * Keep in sync with `config/permissions.php`.
 */
const PERMISSION_ALIASES: Record<string, string[]> = {
    'products.manage':   ['products.view', 'products.create', 'products.update', 'products.delete'],
    'categories.manage': ['categories.view', 'categories.create', 'categories.update', 'categories.delete'],
    'customers.manage':  ['customers.view', 'customers.create', 'customers.update', 'customers.delete'],
    'users.manage':      [
        'employees.view', 'employees.create', 'employees.update', 'employees.delete',
        'roles.view', 'roles.manage',
    ],
    /** Manage implies at least list/view in the UI. */
    'suppliers.manage': ['suppliers.view'],
    'roles.manage':     ['roles.view'],
    'adjustments.view':    ['inventory.adjust'],
    'adjustments.create':  ['inventory.adjust'],
    'adjustments.approve': ['inventory.adjust'],
    'transfers.view':      ['inventory.transfer'],
    'transfers.create':    ['inventory.transfer'],
    'transfers.approve':   ['inventory.transfer'],
    'transfers.post':      ['inventory.transfer'],
    'transfers.receive':   ['inventory.transfer'],
    /** Granular bundle keys from /auth/me — expand to legacy keys the UI and routes still check. */
    'inventory.adjust': [
        'adjustments.view', 'adjustments.create', 'adjustments.approve',
    ],
    'inventory.transfer': [
        'transfers.view', 'transfers.create', 'transfers.approve', 'transfers.post', 'transfers.receive',
    ],
    // Stock counts: granular bundle key used by some tenants / roles
    'inventory.count':     ['stock-counts.view', 'stock-counts.create', 'stock-counts.post'],
    'stock-counts.view':   ['inventory.count'],
    'stock-counts.create': ['inventory.count'],
    'stock-counts.post':   ['inventory.count'],
    'purchases.view':      ['receipts.view'],
    'purchases.create':    ['receipts.create'],
};

function expandPermissions(keys: string[] | undefined | null): Set<string> {
    const result = new Set<string>();
    if (!keys) return result;
    for (const key of keys) {
        result.add(key);
        const expanded = PERMISSION_ALIASES[key];
        if (expanded) {
            for (const k of expanded) result.add(k);
        }
    }
    return result;
}

// Module-level cache: avoids recreating the Set on every can()/canAny() call.
// Keyed by the permissions array reference (stable within a session).
const _permCache = new WeakMap<string[], Set<string>>();

function expandPermissionsCached(keys: string[] | undefined | null): Set<string> {
    if (!keys || keys.length === 0) return new Set();
    const cached = _permCache.get(keys);
    if (cached) return cached;
    const result = expandPermissions(keys);
    _permCache.set(keys, result);
    return result;
}

interface AuthState {
    // Tenant auth
    user: User | null;
    token: string | null;
    setAuth: (user: User, token: string) => void;
    clearAuth: () => void;
    can: (permission: string) => boolean;
    canAny: (permissions: string[]) => boolean;
    hasRole: (role: string) => boolean;
    hasFeature: (feature: string) => boolean;
    vendorHasReservations: () => boolean;
    setSubscriptionStatus: (status: string) => void;

    // Admin auth (stored separately so both can coexist in dev)
    adminUser: AdminUser | null;
    adminToken: string | null;
    setAdminAuth: (user: AdminUser, token: string) => void;
    clearAdminAuth: () => void;
}

export const useAuthStore = create<AuthState>()(
    persist(
        (set, get) => ({
            user:  null,
            token: null,

            setAuth: (user, token) => set({ user, token }),
            clearAuth: () => {
                clearVendorInlineTheme(document.documentElement);
                useVendorBrandingStore.getState().clear();
                queryClient.removeQueries({ queryKey: ['vendor-branding'] });
                set({ user: null, token: null });
            },
            setSubscriptionStatus: (status) => set((state) => ({
                user: state.user ? { ...state.user, subscription_status: status } : null,
            })),
            can: (permission) => {
                const { user } = get();
                if (!user) return false;
                if (user.is_super_admin) return true;
                return expandPermissionsCached(user.permissions).has(permission);
            },
            canAny: (permissions) => {
                const { user } = get();
                if (!user) return false;
                if (user.is_super_admin) return true;
                const expanded = expandPermissionsCached(user.permissions);
                for (const p of permissions) {
                    if (expanded.has(p)) return true;
                }
                return false;
            },
            hasRole: (role) => {
                const { user } = get();
                if (!user) return false;
                if (user.is_super_admin) return true;
                const names = user.role_objects?.map((r) => r.name) ?? user.roles ?? [];
                return names.includes(role);
            },
            hasFeature: (feature) => {
                const { user } = get();
                const features = user?.features ?? [];
                if (features.length === 0) return true;
                return features.includes(feature);
            },
            vendorHasReservations: () => {
                const { user } = get();
                return !!(user?.reservations_enabled);
            },

            adminUser:  null,
            adminToken: null,

            setAdminAuth: (adminUser, adminToken) => set({ adminUser, adminToken }),
            clearAdminAuth: () => set({ adminUser: null, adminToken: null }),
        }),
        { name: 'auth' }
    )
);
