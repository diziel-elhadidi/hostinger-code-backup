import './i18n'; // must be first — initialises i18next before any component renders
import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';

import AppLayout from '@/layouts/AppLayout';
import AuthLayout from '@/layouts/AuthLayout';
import PosLayout from '@/layouts/PosLayout';
import AdminLayout from '@/layouts/AdminLayout';
import StorefrontLayout from '@/layouts/StorefrontLayout';
import BookingLayout from '@/layouts/BookingLayout';
import ProtectedRoute from '@/components/shared/ProtectedRoute';
import SubscriptionGuard from '@/components/shared/SubscriptionGuard';
import AdminProtectedRoute from '@/components/admin/AdminProtectedRoute';
import RequirePermission from '@/components/shared/RequirePermission';
import RequireFeature from '@/components/shared/RequireFeature';
import VendorBrandingProvider from '@/components/shared/VendorBrandingProvider';
import { ADMIN_NAV_ROUTES } from '@/config/adminNavigation';
import { useAuthStore } from '@/stores/authStore';

import '../css/app.css';
import { getAppBasename } from '@/lib/publicPath';
import { hydrateThemeFromStorage } from '@/stores/themeStore';

hydrateThemeFromStorage();

// ── All pages lazy-loaded for optimal bundle splitting ─────────────────────────

// Auth
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'));

// Dashboard app — high-frequency operational screens
const DashboardPage      = lazy(() => import('@/pages/dashboard/DashboardPage'));
const OrdersPage         = lazy(() => import('@/pages/orders/OrdersPage'));
const ProductsPage       = lazy(() => import('@/pages/products/ProductsPage'));
const CategoriesPage     = lazy(() => import('@/pages/categories/CategoriesPage'));
const CustomersPage      = lazy(() => import('@/pages/customers/CustomersPage'));
const BranchesPage       = lazy(() => import('@/pages/branches/BranchesPage'));
const UsersPage          = lazy(() => import('@/pages/users/UsersPage'));
const ActivityLogPage    = lazy(() => import('@/pages/activity-log/ActivityLogPage'));
const NotificationsPage  = lazy(() => import('@/pages/notifications/NotificationsPage'));

// Suppliers & purchasing
const SuppliersPage            = lazy(() => import('@/pages/suppliers/SuppliersPage'));
const SupplierLedgerPage       = lazy(() => import('@/pages/suppliers/SupplierLedgerPage'));
const SupplierLedgerDetailPage = lazy(() => import('@/pages/suppliers/SupplierLedgerDetailPage'));
const SupplierAgingPage        = lazy(() => import('@/pages/suppliers/SupplierAgingPage'));
const ReceiptsPage             = lazy(() => import('@/pages/receipts/ReceiptsPage'));
const AdjustmentsPage          = lazy(() => import('@/pages/adjustments/AdjustmentsPage'));

// Warehouses
const WarehousesPage     = lazy(() => import('@/pages/warehouses/WarehousesPage'));
const WarehouseCreatePage = lazy(() => import('@/pages/warehouses/WarehouseCreatePage'));
const WarehouseEditPage  = lazy(() => import('@/pages/warehouses/WarehouseEditPage'));

// Inventory (already lazy, kept consistent)
const InventoryPage          = lazy(() => import('@/pages/inventory/InventoryPage'));
const WarehouseStockPage     = lazy(() => import('@/pages/inventory/WarehouseStockPage'));
const InventoryMovementsPage = lazy(() => import('@/pages/inventory/InventoryMovementsPage'));
const InventoryCostLayersPage = lazy(() => import('@/pages/inventory/InventoryCostLayersPage'));

// Transfers & stock counts
const TransfersPage       = lazy(() => import('@/pages/transfers/TransfersPage'));
const TransferCreatePage  = lazy(() => import('@/pages/transfers/TransferCreatePage'));
const TransferDetailsPage = lazy(() => import('@/pages/transfers/TransferDetailsPage'));
const StockCountsPage     = lazy(() => import('@/pages/stock-counts/StockCountsPage'));
const StockCountCreatePage  = lazy(() => import('@/pages/stock-counts/StockCountCreatePage'));
const StockCountDetailsPage = lazy(() => import('@/pages/stock-counts/StockCountDetailsPage'));

// Reports & settings
const ReportsPage          = lazy(() => import('@/pages/reports/ReportsPage'));
const InventoryReportsPage = lazy(() => import('@/pages/reports/inventory/InventoryReportsPage'));
const FinancialReportsPage = lazy(() => import('@/pages/reports/financial/FinancialReportsPage'));
const DevicesSettingsPage  = lazy(() => import('@/pages/settings/DevicesSettingsPage'));
const StoreSettingsPage    = lazy(() => import('@/pages/settings/StoreSettingsPage'));
const HomepageBuilderPage  = lazy(() => import('@/pages/homepage-builder/HomepageBuilderPage'));
const MenuPage             = lazy(() => import('@/pages/menu/MenuPage'));
const RolesPage            = lazy(() => import('@/pages/settings/roles/RolesPage'));
const RoleEditorPage       = lazy(() => import('@/pages/settings/roles/RoleEditorPage'));

// Reservations
const ReservationsPage        = lazy(() => import('@/pages/reservations/ReservationsPage'));
const ReservationSettingsPage = lazy(() => import('@/pages/reservations/ReservationSettingsPage'));

// POS
const PosPage             = lazy(() => import('@/pages/pos/PosPage'));
const PosReceiptPrintPage = lazy(() => import('@/pages/pos/PosReceiptPrintPage'));

// Admin panel
const AdminLoginPage         = lazy(() => import('@/pages/admin/login/AdminLoginPage'));
const AdminDashboardPage     = lazy(() => import('@/pages/admin/dashboard/AdminDashboardPage'));
const AdminVendorsPage       = lazy(() => import('@/pages/admin/vendors/AdminVendorsPage'));
const AdminVendorCreatePage  = lazy(() => import('@/pages/admin/vendors/AdminVendorCreatePage'));
const AdminVendorEditPage    = lazy(() => import('@/pages/admin/vendors/AdminVendorEditPage'));
const AdminPlaceholderPage   = lazy(() => import('@/pages/admin/AdminPlaceholderPage'));
const AdminSubscriptionsPage = lazy(() => import('@/pages/admin/subscriptions/AdminSubscriptionsPage'));
const AdminAnalyticsPage     = lazy(() => import('@/pages/admin/analytics/AdminAnalyticsPage'));
const AdminPlansPage         = lazy(() => import('@/pages/admin/plans/AdminPlansPage'));
const AdminBillingPage       = lazy(() => import('@/pages/admin/billing/AdminBillingPage'));
const AdminFinancePage       = lazy(() => import('@/pages/admin/finance/AdminFinancePage'));

// Storefront (public, no auth)
const StorefrontHomePage          = lazy(() => import('@/pages/storefront/StorefrontHomePage'));
const StorefrontProductsPage      = lazy(() => import('@/pages/storefront/StorefrontProductsPage'));
const StorefrontProductDetailPage = lazy(() => import('@/pages/storefront/StorefrontProductDetailPage'));
const StorefrontCartPage          = lazy(() => import('@/pages/storefront/StorefrontCartPage'));
const StorefrontCheckoutPage      = lazy(() => import('@/pages/storefront/StorefrontCheckoutPage'));
const StorefrontOrderSuccessPage  = lazy(() => import('@/pages/storefront/StorefrontOrderSuccessPage'));
const StorefrontAboutPage         = lazy(() => import('@/pages/storefront/StorefrontAboutPage'));
const StorefrontContactPage       = lazy(() => import('@/pages/storefront/StorefrontContactPage'));
const StorefrontCategoryPage      = lazy(() => import('@/pages/storefront/StorefrontCategoryPage'));
const StorefrontOrderTrackingPage = lazy(() => import('@/pages/storefront/StorefrontOrderTrackingPage'));
const StorefrontReservationPage   = lazy(() => import('@/pages/storefront/StorefrontReservationPage'));

// Public standalone pages
const OrderTrackingPage = lazy(() => import('@/pages/tracking/OrderTrackingPage'));
const OrderLookupPage   = lazy(() => import('@/pages/tracking/OrderLookupPage'));
const BookingPage       = lazy(() => import('@/pages/booking/BookingPage'));

// ── Helpers ────────────────────────────────────────────────────────────────────

function DefaultRedirect() {
    const canAny = useAuthStore((s) => s.canAny);
    return <Navigate to={canAny(['dashboard.view', 'reports.view']) ? '/dashboard' : '/pos'} replace />;
}

createRoot(document.getElementById('app')!).render(
    <StrictMode>
        <QueryClientProvider client={queryClient}>
            <BrowserRouter basename={getAppBasename()}>
                <VendorBrandingProvider>
                <Routes>
                    {/* Auth */}
                    <Route element={<AuthLayout />}>
                        <Route path="/login" element={<LoginPage />} />
                    </Route>

                    {/* POS terminal — full screen */}
                    <Route element={<ProtectedRoute permission="orders.create" />}>
                        <Route element={<PosLayout />}>
                            <Route element={<SubscriptionGuard />}>
                                <Route path="/pos" element={<PosPage />} />
                                <Route path="/pos/receipt" element={<PosReceiptPrintPage />} />
                            </Route>
                        </Route>
                    </Route>

                    {/* Dashboard app — Suspense lives in AppLayout's Outlet */}
                    <Route element={<ProtectedRoute />}>
                        <Route element={<AppLayout />}>
                            <Route element={<SubscriptionGuard />}>
                                <Route
                                    path="/dashboard"
                                    element={
                                        <RequirePermission anyOf={['dashboard.view', 'reports.view']} redirectTo="/pos">
                                            <DashboardPage />
                                        </RequirePermission>
                                    }
                                />
                                <Route path="/products"    element={<RequireFeature feature="catalog"><ProductsPage /></RequireFeature>} />
                                <Route path="/orders"      element={<OrdersPage />} />
                                <Route path="/categories"  element={<RequireFeature feature="catalog"><CategoriesPage /></RequireFeature>} />
                                <Route
                                    path="/inventory"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission permission="inventory.view">
                                                <InventoryPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route path="/customers" element={<RequireFeature feature="customers"><CustomersPage /></RequireFeature>} />
                                <Route
                                    path="/reports"
                                    element={
                                        <RequireFeature feature="reports" redirectTo="/pos">
                                            <RequirePermission permission="reports.view" redirectTo="/pos">
                                                <ReportsPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/reports/inventory"
                                    element={
                                        <RequireFeature feature="reports" redirectTo="/pos">
                                            <RequirePermission permission="reports.view" redirectTo="/pos">
                                                <InventoryReportsPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/reports/financial"
                                    element={
                                        <RequireFeature feature="reports" redirectTo="/pos">
                                            <RequirePermission permission="reports.view" redirectTo="/pos">
                                                <FinancialReportsPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/dashboard/store"
                                    element={
                                        <RequirePermission permission="branding.manage">
                                            <StoreSettingsPage />
                                        </RequirePermission>
                                    }
                                />
                                <Route
                                    path="/dashboard/store/homepage-builder"
                                    element={
                                        <RequirePermission permission="branding.manage">
                                            <HomepageBuilderPage />
                                        </RequirePermission>
                                    }
                                />
                                <Route
                                    path="/dashboard/menu"
                                    element={
                                        <RequirePermission anyOf={['menu.view', 'menu.create', 'menu.update', 'menu.delete']}>
                                            <MenuPage />
                                        </RequirePermission>
                                    }
                                />
                                <Route
                                    path="/settings/devices"
                                    element={
                                        <RequireFeature feature="devices">
                                            <DevicesSettingsPage />
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/activity-log"
                                    element={
                                        <RequireFeature feature="reports" redirectTo="/pos">
                                            <RequirePermission anyOf={['reports.view', 'activity.view']} redirectTo="/pos">
                                                <ActivityLogPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/users"
                                    element={
                                        <RequireFeature feature="operations">
                                            <RequirePermission permission="employees.view">
                                                <UsersPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/dashboard/settings/roles"
                                    element={
                                        <RequirePermission anyOf={['roles.view', 'roles.manage', 'users.manage']}>
                                            <RolesPage />
                                        </RequirePermission>
                                    }
                                />
                                <Route
                                    path="/dashboard/settings/roles/create"
                                    element={
                                        <RequirePermission permission="roles.manage">
                                            <RoleEditorPage />
                                        </RequirePermission>
                                    }
                                />
                                <Route
                                    path="/dashboard/settings/roles/:id/edit"
                                    element={
                                        <RequirePermission permission="roles.manage">
                                            <RoleEditorPage />
                                        </RequirePermission>
                                    }
                                />
                                <Route
                                    path="/branches"
                                    element={
                                        <RequireFeature feature="operations">
                                            <RequirePermission anyOf={['branches.view', 'branches.manage']}>
                                                <BranchesPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route path="/notifications" element={<NotificationsPage />} />
                                <Route
                                    path="/reservations"
                                    element={
                                        <RequirePermission anyOf={['reservations.view', 'reservations.update', 'reservations.manage']}>
                                            <ReservationsPage />
                                        </RequirePermission>
                                    }
                                />
                                <Route
                                    path="/dashboard/reservations/settings"
                                    element={
                                        <RequirePermission anyOf={['reservations.manage', 'branding.manage']}>
                                            <ReservationSettingsPage />
                                        </RequirePermission>
                                    }
                                />
                                <Route
                                    path="/suppliers"
                                    element={
                                        <RequireFeature feature="purchasing">
                                            <RequirePermission anyOf={['suppliers.view', 'suppliers.manage']}>
                                                <SuppliersPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/suppliers/ledger"
                                    element={
                                        <RequireFeature feature="purchasing">
                                            <RequirePermission permission="supplier-ledger.view">
                                                <SupplierLedgerPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/suppliers/:id/ledger"
                                    element={
                                        <RequireFeature feature="purchasing">
                                            <RequirePermission permission="supplier-ledger.view">
                                                <SupplierLedgerDetailPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/suppliers/aging"
                                    element={
                                        <RequireFeature feature="purchasing">
                                            <RequirePermission permission="supplier-ledger.view">
                                                <SupplierAgingPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/receipts"
                                    element={
                                        <RequireFeature feature="purchasing">
                                            <RequirePermission permission="receipts.view">
                                                <ReceiptsPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/adjustments"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission anyOf={['adjustments.view', 'inventory.adjust']}>
                                                <AdjustmentsPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/warehouses"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission permission="warehouses.view">
                                                <WarehousesPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/warehouses/create"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission permission="warehouses.manage">
                                                <WarehouseCreatePage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/warehouses/:id/edit"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission permission="warehouses.manage">
                                                <WarehouseEditPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/inventory/warehouses"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission permission="inventory.view">
                                                <WarehouseStockPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/inventory/movements"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission permission="inventory.movements.view">
                                                <InventoryMovementsPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/inventory/cost-layers"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission permission="inventory.view">
                                                <InventoryCostLayersPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/transfers"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission anyOf={['transfers.view', 'inventory.transfer']}>
                                                <TransfersPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/transfers/create"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission anyOf={['transfers.create', 'inventory.transfer']}>
                                                <TransferCreatePage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/transfers/:id"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission anyOf={['transfers.view', 'inventory.transfer']}>
                                                <TransferDetailsPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/stock-counts"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission anyOf={['stock-counts.view', 'inventory.count']}>
                                                <StockCountsPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/stock-counts/create"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission anyOf={['stock-counts.create', 'inventory.count']}>
                                                <StockCountCreatePage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                                <Route
                                    path="/stock-counts/:id"
                                    element={
                                        <RequireFeature feature="inventory">
                                            <RequirePermission anyOf={['stock-counts.view', 'inventory.count']}>
                                                <StockCountDetailsPage />
                                            </RequirePermission>
                                        </RequireFeature>
                                    }
                                />
                            </Route>
                        </Route>
                    </Route>

                    {/* Admin */}
                    <Route path="/admin/login" element={<Suspense fallback={null}><AdminLoginPage /></Suspense>} />
                    <Route element={<AdminProtectedRoute />}>
                        <Route element={<AdminLayout />}>
                            <Route path={ADMIN_NAV_ROUTES.dashboard}     element={<AdminDashboardPage />} />
                            <Route path={ADMIN_NAV_ROUTES.vendors}        element={<AdminVendorsPage />} />
                            <Route path={ADMIN_NAV_ROUTES.vendorCreate}   element={<AdminVendorCreatePage />} />
                            <Route path="/admin/vendors/:vendorId/edit"   element={<AdminVendorEditPage />} />
                            <Route path={ADMIN_NAV_ROUTES.subscriptions}  element={<AdminSubscriptionsPage />} />
                            <Route path={ADMIN_NAV_ROUTES.plans}          element={<AdminPlansPage />} />
                            <Route path={ADMIN_NAV_ROUTES.billing}        element={<AdminBillingPage />} />
                            <Route path={ADMIN_NAV_ROUTES.finance}        element={<AdminFinancePage />} />
                            <Route path={ADMIN_NAV_ROUTES.analytics}      element={<AdminAnalyticsPage />} />
                            <Route path={ADMIN_NAV_ROUTES.logs}           element={<AdminPlaceholderPage title="System Logs" />} />
                            <Route path={ADMIN_NAV_ROUTES.settings}       element={<AdminPlaceholderPage title="Settings" />} />
                            <Route path="/admin" element={<Navigate to={ADMIN_NAV_ROUTES.dashboard} replace />} />
                        </Route>
                    </Route>

                    {/* Public storefront — no auth */}
                    <Route path="/store/:vendorSlug" element={<StorefrontLayout />}>
                        <Route index                          element={<StorefrontHomePage />} />
                        <Route path="products"               element={<StorefrontProductsPage />} />
                        <Route path="about"                  element={<StorefrontAboutPage />} />
                        <Route path="contact"                element={<StorefrontContactPage />} />
                        <Route path="category/:id"           element={<StorefrontCategoryPage />} />
                        <Route path="products/:productId"    element={<StorefrontProductDetailPage />} />
                        <Route path="cart"                   element={<StorefrontCartPage />} />
                        <Route path="checkout"               element={<StorefrontCheckoutPage />} />
                        <Route path="orders/:reference"      element={<StorefrontOrderSuccessPage />} />
                        <Route path="order/:reference"       element={<StorefrontOrderTrackingPage />} />
                        <Route path="reservations"           element={<StorefrontReservationPage />} />
                    </Route>

                    {/* Standalone public booking */}
                    <Route element={<BookingLayout />}>
                        <Route path="/booking/:slug" element={<BookingPage />} />
                    </Route>

                    {/* Standalone public order tracking */}
                    <Route path="/track/:vendorSlug/:trackingToken" element={<Suspense fallback={null}><OrderTrackingPage /></Suspense>} />
                    <Route path="/track/:vendorSlug"                element={<Suspense fallback={null}><OrderLookupPage /></Suspense>} />

                    <Route path="/"  element={<DefaultRedirect />} />
                    <Route path="*" element={<DefaultRedirect />} />
                </Routes>
                </VendorBrandingProvider>
            </BrowserRouter>
        </QueryClientProvider>
    </StrictMode>
);
