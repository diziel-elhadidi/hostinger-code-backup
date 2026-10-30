import { useMemo } from 'react';
import { NavLink } from 'react-router-dom';
import {
    LayoutDashboard,
    ShoppingCart,
    Package,
    Tag,
    BarChart2,
    ClipboardList,
    Users,
    GitBranch,
    TabletSmartphone,
    UserCog,
    ActivityIcon,
    FileBarChart,
    Bell,
    Truck,
    PackageCheck,
    SlidersHorizontal,
    Warehouse,
    ArrowLeftRight,
    PieChart,
    BookOpen,
    Clock,
    Store,
    Layers,
    ShieldCheck,
    CalendarCheck,
    Settings,
    type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from 'react-i18next';

/** Canonical POS app paths — use for links, redirects, and tests */
export const POS_APP_NAV_ROUTES = {
    dashboard:        '/dashboard',
    pos:              '/pos',
    orders:           '/orders',
    products:         '/products',
    categories:       '/categories',
    customers:        '/customers',
    inventory:        '/inventory',
    inventoryWh:      '/inventory/warehouses',
    inventoryMoves:   '/inventory/movements',
    inventoryCostLayers: '/inventory/cost-layers',
    warehouses:       '/warehouses',
    branches:         '/branches',
    users:            '/users',
    activityLog:      '/activity-log',
    reports:          '/reports',
    inventoryReports: '/reports/inventory',
    financialReports: '/reports/financial',
    notifications:    '/notifications',
    settingsDevices:  '/settings/devices',
    settingsRoles:    '/dashboard/settings/roles',
    storeSettings:    '/dashboard/store',
    homepageBuilder:  '/dashboard/store/homepage-builder',
    electronicMenu:   '/dashboard/menu',
    suppliers:        '/suppliers',
    supplierLedger:   '/suppliers/ledger',
    supplierAging:    '/suppliers/aging',
    receipts:         '/receipts',
    adjustments:      '/adjustments',
    transfers:        '/transfers',
    stockCounts:      '/stock-counts',
    reservations:         '/reservations',
    reservationSettings:  '/dashboard/reservations/settings',
} as const;

export type PosAppNavRouteKey = keyof typeof POS_APP_NAV_ROUTES;

interface NavItem {
    to: string;
    labelKey: string;
    icon: LucideIcon;
    permission?: string;
    /** Show if user has any of these (OR). Takes precedence over `permission` when set. */
    permissionsAny?: string[];
    featureKey?: string;
    /** When true, only show if vendor has reservations enabled. */
    requiresReservations?: boolean;
    /** When true, only an exact pathname match counts as active (no nested segments). */
    end?: boolean;
}

interface NavSection {
    titleKey?: string;
    items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
    {
        items: [
            {
                to: POS_APP_NAV_ROUTES.dashboard,
                labelKey: 'nav.dashboard',
                icon: LayoutDashboard,
                permissionsAny: ['dashboard.view', 'reports.view'],
            },
        ],
    },
    {
        titleKey: 'navSection.sales',
        items: [
            {
                to: POS_APP_NAV_ROUTES.pos,
                labelKey: 'nav.pos',
                icon: ShoppingCart,
                permission: 'orders.create',
            },
            {
                to: POS_APP_NAV_ROUTES.orders,
                labelKey: 'nav.orders',
                icon: ClipboardList,
                permissionsAny: ['orders.view', 'orders.create', 'orders.update_status', 'orders.refund'],
            },
            {
                to: POS_APP_NAV_ROUTES.reservations,
                labelKey: 'nav.reservations',
                icon: CalendarCheck,
                permissionsAny: ['reservations.view', 'reservations.update', 'reservations.manage'],
                requiresReservations: true,
                end: true,
            },
            {
                to: POS_APP_NAV_ROUTES.reservationSettings,
                labelKey: 'nav.reservationSettings',
                icon: Settings,
                permissionsAny: ['reservations.manage', 'branding.manage'],
                requiresReservations: true,
            },
            {
                to: POS_APP_NAV_ROUTES.reports,
                labelKey: 'nav.reports',
                icon: FileBarChart,
                permission: 'reports.view',
                featureKey: 'reports',
            },
            {
                to: POS_APP_NAV_ROUTES.inventoryReports,
                labelKey: 'nav.inventoryReports',
                icon: FileBarChart,
                permission: 'reports.view',
                featureKey: 'reports',
            },
            {
                to: POS_APP_NAV_ROUTES.financialReports,
                labelKey: 'nav.financialReports',
                icon: PieChart,
                permission: 'reports.view',
                featureKey: 'reports',
            },
        ],
    },
    {
        titleKey: 'navSection.catalog',
        items: [
            { to: POS_APP_NAV_ROUTES.products,   labelKey: 'nav.products',   icon: Package, featureKey: 'catalog' },
            { to: POS_APP_NAV_ROUTES.categories, labelKey: 'nav.categories', icon: Tag, featureKey: 'catalog' },
        ],
    },
    {
        titleKey: 'navSection.customers',
        items: [{ to: POS_APP_NAV_ROUTES.customers, labelKey: 'nav.customers', icon: Users, featureKey: 'customers' }],
    },
    {
        titleKey: 'navSection.purchasing',
        items: [
            {
                to: POS_APP_NAV_ROUTES.suppliers,
                labelKey: 'nav.suppliers',
                icon: Truck,
                permissionsAny: ['suppliers.view', 'suppliers.manage'],
                featureKey: 'purchasing',
            },
            {
                to: POS_APP_NAV_ROUTES.supplierLedger,
                labelKey: 'nav.supplierLedger',
                icon: BookOpen,
                permission: 'supplier-ledger.view',
                featureKey: 'purchasing',
                end: true,
            },
            {
                to: POS_APP_NAV_ROUTES.supplierAging,
                labelKey: 'nav.supplierAging',
                icon: Clock,
                permission: 'supplier-ledger.view',
                featureKey: 'purchasing',
            },
            {
                to: POS_APP_NAV_ROUTES.receipts,
                labelKey: 'nav.receipts',
                icon: PackageCheck,
                permissionsAny: ['receipts.view', 'purchases.view'],
                featureKey: 'purchasing',
            },
        ],
    },
    {
        titleKey: 'navSection.inventory',
        items: [
            {
                to: POS_APP_NAV_ROUTES.warehouses,
                labelKey: 'nav.warehouses',
                icon: Warehouse,
                permission: 'warehouses.view',
                featureKey: 'inventory',
            },
            {
                to: POS_APP_NAV_ROUTES.inventoryWh,
                labelKey: 'nav.stockByWarehouse',
                icon: BarChart2,
                permission: 'inventory.view',
                featureKey: 'inventory',
            },
            {
                to: POS_APP_NAV_ROUTES.inventoryMoves,
                labelKey: 'nav.inventoryMovements',
                icon: ActivityIcon,
                permission: 'inventory.movements.view',
                featureKey: 'inventory',
            },
            {
                to: POS_APP_NAV_ROUTES.inventoryCostLayers,
                labelKey: 'nav.inventoryCostLayers',
                icon: ActivityIcon,
                permission: 'inventory.view',
                featureKey: 'inventory',
            },
            {
                to: POS_APP_NAV_ROUTES.adjustments,
                labelKey: 'nav.adjustments',
                icon: SlidersHorizontal,
                permissionsAny: ['adjustments.view', 'inventory.adjust'],
                featureKey: 'inventory',
            },
            {
                to: POS_APP_NAV_ROUTES.transfers,
                labelKey: 'nav.transfers',
                icon: ArrowLeftRight,
                permissionsAny: ['transfers.view', 'inventory.transfer'],
                featureKey: 'inventory',
            },
            {
                to: POS_APP_NAV_ROUTES.stockCounts,
                labelKey: 'nav.stockCounts',
                icon: ClipboardList,
                permissionsAny: ['stock-counts.view', 'inventory.count'],
                featureKey: 'inventory',
            },
        ],
    },
    {
        titleKey: 'navSection.operations',
        items: [
            {
                to: POS_APP_NAV_ROUTES.branches,
                labelKey: 'nav.branches',
                icon: GitBranch,
                permissionsAny: ['branches.view', 'branches.manage'],
                featureKey: 'operations',
            },
            {
                to: POS_APP_NAV_ROUTES.users,
                labelKey: 'nav.users',
                icon: UserCog,
                permission: 'employees.view',
                featureKey: 'operations',
            },
            {
                to: POS_APP_NAV_ROUTES.settingsRoles,
                labelKey: 'nav.rolesPermissions',
                icon: ShieldCheck,
                permissionsAny: ['roles.view', 'roles.manage', 'users.manage'],
                end: true,
            },
            {
                to: POS_APP_NAV_ROUTES.inventory,
                labelKey: 'nav.inventory',
                icon: BarChart2,
                permission: 'inventory.view',
                featureKey: 'inventory',
            },
            {
                to: POS_APP_NAV_ROUTES.activityLog,
                labelKey: 'nav.activityLog',
                icon: ActivityIcon,
                permissionsAny: ['reports.view', 'activity.view'],
                featureKey: 'reports',
            },
            {
                to: POS_APP_NAV_ROUTES.notifications,
                labelKey: 'nav.notifications',
                icon: Bell,
            },
            {
                to: POS_APP_NAV_ROUTES.storeSettings,
                labelKey: 'nav.storeSettings',
                icon: Store,
                permission: 'branding.manage',
                end: true,
            },
            {
                to: POS_APP_NAV_ROUTES.homepageBuilder,
                labelKey: 'nav.homepageBuilder',
                icon: Layers,
                permission: 'branding.manage',
            },
            {
                to: POS_APP_NAV_ROUTES.electronicMenu,
                labelKey: 'nav.electronicMenu',
                icon: BookOpen,
                permissionsAny: ['menu.view', 'menu.create', 'menu.update', 'menu.delete'],
                end: true,
            },
            {
                to: POS_APP_NAV_ROUTES.settingsDevices,
                labelKey: 'nav.settingsDevices',
                icon: TabletSmartphone,
                featureKey: 'devices',
            },
        ],
    },
];

interface Props {
    collapsed: boolean;
    onNavigate?: () => void;
}

export default function SidebarNav({ collapsed, onNavigate }: Props) {
    const can = useAuthStore((s) => s.can);
    const canAny = useAuthStore((s) => s.canAny);
    const hasFeature = useAuthStore((s) => s.hasFeature);
    const vendorHasReservations = useAuthStore((s) => s.vendorHasReservations);
    const user = useAuthStore((s) => s.user);
    const { t } = useTranslation();

    const visibleSections = useMemo(() => NAV_SECTIONS.map((section) => ({
        ...section,
        items: section.items.filter((item) => {
            const permOk = item.permissionsAny?.length
                ? canAny(item.permissionsAny)
                : !item.permission || can(item.permission);
            const featureOk = !item.featureKey || hasFeature(item.featureKey);
            const reservationsOk = !item.requiresReservations || vendorHasReservations();
            return permOk && featureOk && reservationsOk;
        }),
    })).filter((section) => section.items.length > 0),
    // Recompute only when the authenticated user changes (permissions/features live on user)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user]);

    return (
        <nav className="flex flex-col gap-0.5 px-2">
            {visibleSections.map((section, sectionIndex) => (
                <div
                    key={section.titleKey ?? `section-${sectionIndex}`}
                    className={cn(sectionIndex > 0 && 'mt-4')}
                >
                    {section.titleKey && !collapsed && (
                        <p className="px-2.5 mb-1.5 label-overline text-sidebar-foreground/40 select-none">
                            {t(section.titleKey)}
                        </p>
                    )}
                    {section.titleKey && collapsed && sectionIndex > 0 && (
                        <div
                            className="mx-3 mb-2 border-t border-sidebar-border/30"
                            aria-hidden
                        />
                    )}
                    <div className="flex flex-col gap-0.5">
                        {section.items.map(({ to, labelKey, icon: Icon, end }) => (
                            <NavLink
                                key={to}
                                to={to}
                                end={end ?? false}
                                onClick={onNavigate}
                                title={collapsed ? t(labelKey) : undefined}
                                className={({ isActive }) =>
                                    cn(
                                        'group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-all duration-150',
                                        isActive
                                            ? 'bg-primary text-primary-foreground shadow-sm'
                                            : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground',
                                        collapsed && 'justify-center px-2'
                                    )
                                }
                            >
                                <Icon className="w-4 h-4 shrink-0" />
                                {!collapsed && <span className="truncate">{t(labelKey)}</span>}
                            </NavLink>
                        ))}
                    </div>
                </div>
            ))}
        </nav>
    );
}
