<?php

use App\Http\Controllers\Api\StorefrontController;
use App\Http\Controllers\Api\MenuController;
use App\Http\Controllers\Api\PublicMenuController;
use App\Http\Controllers\Api\OrderTrackingController;
use App\Http\Controllers\Api\VendorPageController;
use App\Http\Controllers\Api\GoodsReceiptController;
use App\Http\Controllers\Api\StockAdjustmentController;
use App\Http\Controllers\Api\SupplierController;
use App\Http\Controllers\Api\SupplierLedgerController;
use App\Http\Controllers\Api\WarehouseController;
use App\Http\Controllers\Api\TransferController;
use App\Http\Controllers\Api\StockCountController;
use App\Http\Controllers\Admin\AuthController as AdminAuthController;
use App\Http\Controllers\Admin\BillingPaymentController as AdminBillingPaymentController;
use App\Http\Controllers\Admin\InvoiceController as AdminInvoiceController;
use App\Http\Controllers\Admin\PlanController as AdminPlanController;
use App\Http\Controllers\Admin\SubscriptionController as AdminSubscriptionController;
use App\Http\Controllers\Admin\AnalyticsController as AdminAnalyticsController;
use App\Http\Controllers\Admin\VendorController as AdminVendorController;
use App\Http\Controllers\Admin\PlatformFinanceController as AdminPlatformFinanceController;
use App\Http\Controllers\Admin\PlatformFinanceCategoryController as AdminPlatformFinanceCategoryController;
use App\Http\Controllers\Api\ActivityLogController;
use App\Http\Controllers\Api\ReportsController;
use App\Http\Controllers\Api\FinancialReportsController;
use App\Http\Controllers\Api\BranchController;
use App\Http\Controllers\Api\PermissionController;
use App\Http\Controllers\Api\RoleController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\CategoryController;
use App\Http\Controllers\Api\CustomerController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\ExportController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\PdfController;
use App\Http\Controllers\Api\InventoryController;
use App\Http\Controllers\Api\ImportExportController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\RefundController;
use App\Http\Controllers\Api\UserDeviceController;
use App\Http\Controllers\Api\VendorBrandingController;
use App\Http\Controllers\Api\VendorSettingsController;
use App\Http\Controllers\Api\VendorStoreSettingsController;
use App\Http\Controllers\Api\PublicFirebaseWebConfigController;
use App\Http\Controllers\Api\PublicVendorBrandingController;
use App\Http\Controllers\Api\DeviceTokenController;
use App\Http\Controllers\Api\ReservationController;
use App\Http\Controllers\Api\ReservationSettingsController;
use App\Http\Controllers\Api\StorefrontReservationController;
use App\Http\Controllers\Api\BookingController;
use App\Http\Controllers\Auth\AuthController;
use Illuminate\Support\Facades\Route;

Route::get('public/vendor-branding', [PublicVendorBrandingController::class, 'show']);
Route::get('public/firebase-web-config', [PublicFirebaseWebConfigController::class, 'show']);

// ── Public Booking API (standalone, no auth, no storefront dependency) ────────
Route::prefix('booking/{vendorSlug}')->middleware('throttle:120,1')->group(function () {
    Route::get('/', [BookingController::class, 'show']);
    Route::get('closed-dates', [BookingController::class, 'closedDates']);
    Route::get('slots', [BookingController::class, 'slots']);
    Route::post('/', [BookingController::class, 'store'])->middleware('throttle:10,1');
});

// ── Public Electronic Menu API (no auth) — replaces Firebase slugIndex/menus ──
Route::prefix('public/menu/{slug}')->middleware('throttle:120,1')->group(function () {
    Route::get('/',         [PublicMenuController::class, 'show']);
    Route::get('products',  [PublicMenuController::class, 'products']);
});

// ── Public Storefront API (no auth) ──────────────────────────────────────────
Route::prefix('store/{vendorSlug}')->middleware('throttle:120,1')->group(function () {
    Route::get('/',                          [StorefrontController::class, 'show']);
    Route::get('categories',                 [StorefrontController::class, 'categories']);
    Route::get('products',                   [StorefrontController::class, 'products']);
    Route::get('products/{productId}',       [StorefrontController::class, 'product']);
    Route::post('orders',                    [StorefrontController::class, 'placeOrder']);
    Route::get('orders/{reference}',         [StorefrontController::class, 'orderStatus']);
    Route::get('track/{trackingToken}',      [OrderTrackingController::class, 'show']);
    Route::get('find/{orderNumber}',         [OrderTrackingController::class, 'findByNumber'])->middleware('throttle:15,1');
    Route::get('page/home',                  [StorefrontController::class, 'homepageLayout']);
    Route::post('reservations',              [StorefrontReservationController::class, 'store'])->middleware('throttle:10,1');
});

Route::prefix('auth')->group(function () {
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:login');

    Route::middleware(['auth:sanctum', 'ensure.device.not.blocked', 'resolve.vendor'])->group(function () {
        Route::post('logout', [AuthController::class, 'logout']);
    });
    Route::middleware(['auth:sanctum', 'ensure.device.not.blocked', 'resolve.vendor', 'ensure.vendor.active'])->group(function () {
        Route::get('me', [AuthController::class, 'me']);
    });
});

// Notifications — outside subscription check so expired users can still read alerts
Route::middleware(['auth:sanctum', 'ensure.device.not.blocked', 'resolve.vendor', 'ensure.vendor.active'])->group(function () {
    Route::get('notifications/unread-count',              [NotificationController::class, 'unreadCount']);
    Route::get('notifications',                           [NotificationController::class, 'index']);
    Route::post('notifications/{vendor_notification}/read', [NotificationController::class, 'markRead']);
    Route::post('notifications/read-all',                 [NotificationController::class, 'markAllRead']);
    Route::post('device-token',   [DeviceTokenController::class, 'store']);
    Route::delete('device-token', [DeviceTokenController::class, 'destroy']);
    Route::get('vendor/branding', [VendorBrandingController::class, 'show']);
    Route::get('vendor/settings', [VendorSettingsController::class, 'show']);
    Route::get('vendor/store-settings', [VendorStoreSettingsController::class, 'show']);
});

Route::middleware(['auth:sanctum', 'ensure.device.not.blocked', 'resolve.vendor', 'ensure.vendor.active', 'check.subscription'])->group(function () {

    Route::middleware('permission:branding.manage')->group(function () {
        // POST + PUT: PHP often does not populate uploaded files on PUT multipart requests.
        Route::match(['put', 'post'], 'vendor/branding', [VendorBrandingController::class, 'update']);
        Route::put('vendor/settings', [VendorSettingsController::class, 'update']);
        Route::put('vendor/store-settings', [VendorStoreSettingsController::class, 'update']);
        Route::get('vendor/page/home', [VendorPageController::class, 'show']);
        Route::put('vendor/page/home', [VendorPageController::class, 'update']);
    });

    // ── Electronic Menu (dashboard) — static routes before any wildcards ───────
    Route::middleware('permission:menu.view,menu.create,menu.update,menu.delete')->group(function () {
        Route::get('menu',          [MenuController::class, 'show']);
        Route::get('menu/products', [MenuController::class, 'products']);
    });
    Route::middleware('permission:menu.create,menu.update')->group(function () {
        // POST + PUT: PHP often does not populate uploaded files on PUT multipart requests.
        Route::match(['put', 'post'], 'menu', [MenuController::class, 'update']);
        Route::put('menu/products', [MenuController::class, 'saveProducts']);
        Route::post('menu/logo',    [MenuController::class, 'uploadLogo']);
    });

    // Categories — tree must be before {category} to avoid being treated as an ID
    Route::middleware('feature:catalog')->group(function () {
    Route::get('categories/tree', [CategoryController::class, 'tree']);
    Route::get('categories', [CategoryController::class, 'index']);
    Route::get('categories/{category}', [CategoryController::class, 'show']);
    Route::get('export/categories', [ImportExportController::class, 'exportCategories']);

    Route::middleware('permission:categories.manage,categories.create,categories.update,categories.delete')->group(function () {
        Route::post('categories', [CategoryController::class, 'store']);
        Route::put('categories/{category}', [CategoryController::class, 'update']);
        Route::delete('categories/{category}', [CategoryController::class, 'destroy']);
        Route::post('import/categories', [ImportExportController::class, 'importCategories']);
    });
    });

    // Reservation Settings — static routes MUST come before /{id} wildcard
    Route::middleware('permission:reservations.manage,branding.manage')->group(function () {
        Route::get('reservations/settings',                    [ReservationSettingsController::class, 'show']);
        Route::put('reservations/settings/general',            [ReservationSettingsController::class, 'updateGeneral']);
        Route::put('reservations/settings/time-slots',         [ReservationSettingsController::class, 'updateTimeSlots']);
        Route::put('reservations/settings/schedule',           [ReservationSettingsController::class, 'updateSchedule']);
        Route::post('reservations/settings/exceptions',        [ReservationSettingsController::class, 'storeException']);
        Route::delete('reservations/settings/exceptions/{id}', [ReservationSettingsController::class, 'destroyException']);
    });

    // Reservations — view/manage (parameterised routes after static ones)
    Route::middleware('permission:reservations.view,reservations.update,reservations.manage')->group(function () {
        Route::get('reservations',                          [ReservationController::class, 'index']);
        Route::get('reservations/stats',                   [ReservationController::class, 'stats']);
        Route::get('reservations/{id}',                    [ReservationController::class, 'show']);
    });
    Route::middleware('permission:reservations.update,reservations.manage')->group(function () {
        Route::patch('reservations/{id}/status',           [ReservationController::class, 'updateStatus']);
    });

    // Orders
    Route::get('orders',          [OrderController::class, 'index']);
    Route::get('orders/{order}',  [OrderController::class, 'show']);

    Route::middleware('permission:orders.create')->group(function () {
        Route::post('orders', [OrderController::class, 'store']);
        Route::patch('orders/{order}/status', [OrderController::class, 'updateStatus']);
    });

    // Exports — XLSX
    Route::middleware('permission:reports.export')->prefix('export')->group(function () {
        Route::get('inventory',        [ExportController::class, 'inventory']);
        Route::get('sales',            [ExportController::class, 'sales']);
        Route::get('reports/sales',    [ExportController::class, 'reportSales']);
        Route::get('reports/products', [ExportController::class, 'reportProducts']);
        Route::get('reports/financial/pnl',         [ExportController::class, 'financialPnl']);
        Route::get('reports/financial/sales',       [ExportController::class, 'financialSalesLines']);
        Route::get('reports/financial/inventory',   [ExportController::class, 'financialInventory']);
        Route::get('reports/financial/fifo-profit', [ExportController::class, 'financialFifoProfit']);
    });

    // Supplier Ledger Exports
    Route::middleware('permission:supplier-ledger.export')->prefix('export')->group(function () {
        Route::get('suppliers/ledger',                [ExportController::class, 'suppliersLedger']);
        Route::get('suppliers/aging',                 [ExportController::class, 'suppliersAging']);
        Route::get('suppliers/{supplier}/ledger',     [ExportController::class, 'supplierLedger']);
    });

    // Exports — PDF
    Route::middleware('permission:reports.export')->prefix('export/pdf')->group(function () {
        Route::get('sales',  [PdfController::class, 'salesReport']);
        Route::get('orders', [PdfController::class, 'ordersReport']);
    });

    // Order invoice — anyone who can work with orders in the POS/back office
    Route::middleware('permission:orders.view,orders.create,orders.update_status,orders.refund')->group(function () {
        Route::get('orders/{id}/invoice', [PdfController::class, 'invoice']);
    });

    // Dashboard — either full reports access or dashboard-only role
    Route::middleware(['permission:reports.view,dashboard.view'])->group(function () {
        Route::get('dashboard', [DashboardController::class, 'index']);
    });

    // Reports
    Route::middleware(['permission:reports.view', 'feature:reports'])->prefix('reports')->group(function () {
        Route::get('summary',  [ReportsController::class, 'summary']);
        Route::get('sales',    [ReportsController::class, 'sales']);
        Route::get('products', [ReportsController::class, 'products']);

        Route::prefix('financial')->group(function () {
            Route::get('pnl',         [FinancialReportsController::class, 'pnl']);
            Route::get('sales',       [FinancialReportsController::class, 'sales']);
            Route::get('inventory',   [FinancialReportsController::class, 'inventory']);
            Route::get('fifo-profit', [FinancialReportsController::class, 'fifoProfit']);
            Route::get('summary',     [FinancialReportsController::class, 'summary']);
        });
    });

    // Activity Log — reports role or dedicated activity.view
    Route::middleware(['permission:reports.view,activity.view', 'feature:reports'])->group(function () {
        Route::get('activity-log',       [ActivityLogController::class, 'index']);
        Route::get('activity-log/users', [ActivityLogController::class, 'users']);
    });

    // ── Permissions catalog (vendor-facing) — role UI only ────────────────────
    Route::middleware('permission:roles.view,roles.manage')->group(function () {
        Route::get('permissions', [PermissionController::class, 'index']);
    });

    // ── Roles ─────────────────────────────────────────────────────────────────
    // GET roles is permitted with EITHER `roles.view` OR `roles.manage` so that
    // user-management forms can populate the role dropdown without granting
    // full role administration.
    Route::middleware('permission:roles.view,roles.manage,users.manage,employees.view,employees.create,employees.update')->group(function () {
        Route::get('roles',          [RoleController::class, 'index']);
        Route::get('roles/{role}',   [RoleController::class, 'show']);
    });

    Route::middleware('permission:roles.manage,users.manage')->group(function () {
        Route::post('roles',                  [RoleController::class, 'store']);
        Route::put('roles/{role}',            [RoleController::class, 'update']);
        Route::delete('roles/{role}',         [RoleController::class, 'destroy']);
        Route::post('roles/{role}/clone',     [RoleController::class, 'clone']);
    });

    // ── Employees / Users ─────────────────────────────────────────────────────
    Route::middleware(['feature:operations'])->group(function () {
        Route::middleware('permission:employees.view,users.manage')->group(function () {
            Route::get('users',         [UserController::class, 'index']);
        });

        Route::middleware('permission:employees.create,users.manage')->group(function () {
            Route::post('users',        [UserController::class, 'store']);
        });

        Route::middleware('permission:employees.update,users.manage')->group(function () {
            Route::put('users/{user}',          [UserController::class, 'update']);
            Route::post('users/{user}/roles',   [UserController::class, 'syncRoles']);
        });

        Route::middleware('permission:employees.delete,users.manage')->group(function () {
            Route::delete('users/{user}', [UserController::class, 'destroy']);
        });
    });

    // User sessions/devices
    Route::prefix('settings/devices')->middleware('feature:devices')->group(function () {
        Route::get('/', [UserDeviceController::class, 'index']);
        Route::post('logout-all', [UserDeviceController::class, 'logoutAll']);
        Route::post('{device}/logout', [UserDeviceController::class, 'logout']);
        Route::post('{device}/block', [UserDeviceController::class, 'block']);
        Route::post('{device}/unblock', [UserDeviceController::class, 'unblock']);
    });

    // Branches — list visible to viewers; inactive list still requires manage (see controller)
    Route::middleware(['permission:branches.view,branches.manage', 'feature:operations'])->group(function () {
        Route::get('branches', [BranchController::class, 'index']);
    });
    Route::middleware(['permission:branches.manage', 'feature:operations'])->group(function () {
        Route::post('branches', [BranchController::class, 'store']);
        Route::put('branches/{branch}', [BranchController::class, 'update']);
        Route::delete('branches/{branch}', [BranchController::class, 'destroy']);
    });

    // Customers — read
    Route::middleware('feature:customers')->group(function () {
    Route::get('customers',           [CustomerController::class, 'index']);
    Route::get('customers/{customer}', [CustomerController::class, 'show']);

    // Customers — write
    Route::middleware('permission:customers.manage,customers.create,customers.update,customers.delete')->group(function () {
        Route::post('customers',               [CustomerController::class, 'store']);
        Route::put('customers/{customer}',     [CustomerController::class, 'update']);
        Route::delete('customers/{customer}',  [CustomerController::class, 'destroy']);
    });
    });

    // Inventory — GET /inventory is an alias for /inventory/stock (spec compat)
    Route::middleware(['permission:inventory.view', 'feature:inventory'])->get('inventory', [InventoryController::class, 'stock']);

    Route::middleware(['permission:inventory.view', 'feature:inventory'])->prefix('inventory')->group(function () {
        // Read
        Route::get('stock',       [InventoryController::class, 'stock']);
        Route::get('low-stock',   [InventoryController::class, 'lowStock']);
        Route::get('movements',   [InventoryController::class, 'movements']);
        Route::get('cost-layers', [InventoryController::class, 'costLayers']);
        Route::get('cost-layers/{layer}/consumptions', [InventoryController::class, 'costLayerConsumptions']);
        Route::get('audit',       [InventoryController::class, 'audit']);
        Route::get('warehouses',  [InventoryController::class, 'warehouseStock']);
        // Write
        Route::post('adjustment', [InventoryController::class, 'adjust']);
        Route::post('purchase',   [InventoryController::class, 'purchase']);
    });

    // ── Warehouses ────────────────────────────────────────────────────────────
    Route::middleware(['permission:warehouses.view', 'feature:inventory'])->group(function () {
        Route::get('warehouses',             [WarehouseController::class, 'index']);
        Route::get('warehouses/{warehouse}', [WarehouseController::class, 'show']);
    });

    Route::middleware(['permission:warehouses.manage', 'feature:inventory'])->group(function () {
        Route::post('warehouses',                          [WarehouseController::class, 'store']);
        Route::put('warehouses/{warehouse}',               [WarehouseController::class, 'update']);
        Route::delete('warehouses/{warehouse}',            [WarehouseController::class, 'destroy']);
        Route::post('warehouses/{warehouse}/set-default',  [WarehouseController::class, 'setDefault']);
    });

    // Refunds
    Route::middleware('permission:orders.refund')->group(function () {
        Route::post('orders/{order}/refunds', [RefundController::class, 'store']);
    });

    // ── Suppliers ─────────────────────────────────────────────────────────────
    Route::middleware('feature:purchasing')->group(function () {
        // Static routes MUST be declared before {supplier} to avoid matching 'ledger'/'aging' as supplier IDs
        Route::middleware('permission:suppliers.view,suppliers.manage')->group(function () {
            Route::get('suppliers', [SupplierController::class, 'index']);
        });

        Route::middleware('permission:supplier-ledger.view')->group(function () {
            Route::get('suppliers/ledger', [SupplierLedgerController::class, 'index']);
            Route::get('suppliers/aging',  [SupplierLedgerController::class, 'aging']);
        });

        Route::middleware('permission:suppliers.manage')->group(function () {
            Route::post('suppliers', [SupplierController::class, 'store']);
        });

        // Parameterized routes after static ones
        Route::middleware('permission:suppliers.view,suppliers.manage')->group(function () {
            Route::get('suppliers/{supplier}', [SupplierController::class, 'show']);
        });

        Route::middleware('permission:suppliers.manage')->group(function () {
            Route::put('suppliers/{supplier}',    [SupplierController::class, 'update']);
            Route::delete('suppliers/{supplier}', [SupplierController::class, 'destroy']);
        });

        Route::middleware('permission:supplier-ledger.view')->group(function () {
            Route::get('suppliers/{supplier}/ledger', [SupplierLedgerController::class, 'show']);
        });

        Route::middleware('permission:supplier-payments.create')->group(function () {
            Route::post('suppliers/{supplier}/payments', [SupplierLedgerController::class, 'storePayment']);
        });
    });

    // ── Goods Receipts ────────────────────────────────────────────────────────
    Route::middleware(['permission:receipts.view', 'feature:purchasing'])->group(function () {
        Route::get('receipts',           [GoodsReceiptController::class, 'index']);
        Route::get('receipts/{receipt}', [GoodsReceiptController::class, 'show']);
    });

    Route::middleware(['permission:receipts.create', 'feature:purchasing'])->group(function () {
        Route::post('receipts',                       [GoodsReceiptController::class, 'store']);
        Route::put('receipts/{receipt}',              [GoodsReceiptController::class, 'update']);
        Route::delete('receipts/{receipt}',           [GoodsReceiptController::class, 'destroy']);
        Route::post('receipts/{receipt}/cancel',      [GoodsReceiptController::class, 'cancel']);
    });

    Route::middleware(['permission:purchases.approve', 'feature:purchasing'])->group(function () {
        Route::post('receipts/{receipt}/post',        [GoodsReceiptController::class, 'post']);
    });

    // ── Stock Adjustments ─────────────────────────────────────────────────────
    Route::middleware(['permission:adjustments.view,inventory.adjust', 'feature:inventory'])->group(function () {
        Route::get('adjustments',              [StockAdjustmentController::class, 'index']);
        Route::get('adjustments/{adjustment}', [StockAdjustmentController::class, 'show']);
    });

    Route::middleware(['permission:adjustments.create,inventory.adjust', 'feature:inventory'])->group(function () {
        Route::post('adjustments',                         [StockAdjustmentController::class, 'store']);
        Route::put('adjustments/{adjustment}',             [StockAdjustmentController::class, 'update']);
        Route::delete('adjustments/{adjustment}',          [StockAdjustmentController::class, 'destroy']);
        Route::post('adjustments/{adjustment}/cancel',     [StockAdjustmentController::class, 'cancel']);
    });

    Route::middleware(['permission:adjustments.approve,inventory.adjust', 'feature:inventory'])->group(function () {
        Route::post('adjustments/{adjustment}/approve',    [StockAdjustmentController::class, 'approve']);
        Route::post('adjustments/{adjustment}/post',       [StockAdjustmentController::class, 'post']);
    });

    // ── Stock Transfers ───────────────────────────────────────────────────────
    Route::middleware(['permission:transfers.view,inventory.transfer', 'feature:inventory'])->group(function () {
        Route::get('transfers',            [TransferController::class, 'index']);
        Route::get('transfers/{transfer}', [TransferController::class, 'show']);
    });

    Route::middleware(['permission:transfers.create,inventory.transfer', 'feature:inventory'])->group(function () {
        Route::post('transfers', [TransferController::class, 'store']);
    });

    Route::middleware(['permission:transfers.approve,inventory.transfer', 'feature:inventory'])->group(function () {
        Route::post('transfers/{transfer}/approve', [TransferController::class, 'approve']);
    });

    Route::middleware(['permission:transfers.post,inventory.transfer', 'feature:inventory'])->group(function () {
        Route::post('transfers/{transfer}/post',    [TransferController::class, 'post']);
    });

    Route::middleware(['permission:transfers.receive,inventory.transfer', 'feature:inventory'])->group(function () {
        Route::post('transfers/{transfer}/receive', [TransferController::class, 'receive']);
    });

    // ── Stock Counts ──────────────────────────────────────────────────────────
    Route::middleware(['permission:stock-counts.view,inventory.count', 'feature:inventory'])->group(function () {
        Route::get('stock-counts',               [StockCountController::class, 'index']);
        Route::get('stock-counts/{stockCount}',  [StockCountController::class, 'show']);
    });

    Route::middleware(['permission:stock-counts.create,inventory.count', 'feature:inventory'])->group(function () {
        Route::post('stock-counts', [StockCountController::class, 'store']);
    });

    Route::middleware(['permission:stock-counts.post,inventory.count', 'feature:inventory'])->group(function () {
        Route::post('stock-counts/{stockCount}/post', [StockCountController::class, 'post']);
    });

    // Products — read
    Route::middleware('feature:catalog')->group(function () {
    Route::get('products', [ProductController::class, 'index']);
    Route::get('products/{product}', [ProductController::class, 'show']);
    Route::get('export/products', [ImportExportController::class, 'exportProducts']);

    // Products — write
    // Support both legacy alias (`products.manage`) and granular RBAC keys.
    Route::middleware('permission:products.manage,products.create,products.update,products.delete')->group(function () {
        Route::post('products', [ProductController::class, 'store']);
        Route::put('products/{product}', [ProductController::class, 'update']);
        Route::delete('products/{product}', [ProductController::class, 'destroy']);
        Route::post('import/products', [ImportExportController::class, 'importProducts']);
        // Product options (store options/variants)
        Route::get('products/{product}/options',    [\App\Http\Controllers\Api\ProductOptionController::class, 'index']);
        Route::put('products/{product}/options',    [\App\Http\Controllers\Api\ProductOptionController::class, 'sync']);
        Route::delete('products/{product}/options', [\App\Http\Controllers\Api\ProductOptionController::class, 'destroy']);
    });
    });

});

// ── Admin API ─────────────────────────────────────────────────────────────────

Route::prefix('admin')->group(function () {
    // Public admin auth
    Route::prefix('auth')->group(function () {
        Route::post('login',  [AdminAuthController::class, 'login'])->middleware('throttle:login');
    });

    // Protected admin routes — auth:sanctum + ensure.admin (no resolve.vendor)
    Route::middleware(['auth:sanctum', 'ensure.admin'])->group(function () {
        Route::post('auth/logout', [AdminAuthController::class, 'logout']);
        Route::get('auth/me',     [AdminAuthController::class, 'me']);

        Route::get('analytics/summary', [AdminAnalyticsController::class, 'summary']);

        // Vendors
        Route::get('features',         [AdminVendorController::class, 'features']);
        Route::get('vendors',          [AdminVendorController::class, 'index']);
        Route::get('vendors/create',   [AdminVendorController::class, 'create']);
        Route::post('vendors',         [AdminVendorController::class, 'store']);
        Route::get('vendors/{vendor}', [AdminVendorController::class, 'show']);
        Route::put('vendors/{vendor}', [AdminVendorController::class, 'update']);
        Route::delete('vendors/{vendor}', [AdminVendorController::class, 'destroy']);
        Route::post('vendors/{vendor}/toggle-status', [AdminVendorController::class, 'toggleStatus']);

        // Plans
        Route::get('plans',            [AdminPlanController::class, 'index']);
        Route::post('plans',           [AdminPlanController::class, 'store']);
        Route::put('plans/{plan}',     [AdminPlanController::class, 'update']);
        Route::delete('plans/{plan}',  [AdminPlanController::class, 'destroy']);

        // Subscriptions
        Route::get('subscriptions',                               [AdminSubscriptionController::class, 'index']);
        Route::post('vendors/{vendor}/subscriptions',             [AdminSubscriptionController::class, 'store']);
        Route::put('subscriptions/{subscription}',                [AdminSubscriptionController::class, 'update']);

        // Billing — payments
        Route::get('billing/payments',             [AdminBillingPaymentController::class, 'index']);
        Route::post('billing/payments',            [AdminBillingPaymentController::class, 'store']);
        Route::put('billing/payments/{payment}',   [AdminBillingPaymentController::class, 'update']);

        // Billing — invoices
        Route::get('billing/invoices',             [AdminInvoiceController::class, 'index']);
        Route::post('billing/invoices',            [AdminInvoiceController::class, 'store']);
        Route::put('billing/invoices/{invoice}',   [AdminInvoiceController::class, 'update']);

        // Platform finance — revenues & expenses
        Route::get('finance/summary',                          [AdminPlatformFinanceController::class, 'summary']);
        Route::get('finance/entries',                          [AdminPlatformFinanceController::class, 'indexEntries']);
        Route::post('finance/entries',                         [AdminPlatformFinanceController::class, 'storeEntry']);
        Route::get('finance/entries/{entry}',                  [AdminPlatformFinanceController::class, 'showEntry']);
        Route::put('finance/entries/{entry}',                  [AdminPlatformFinanceController::class, 'updateEntry']);
        Route::post('finance/entries/{entry}/void',            [AdminPlatformFinanceController::class, 'voidEntry']);
        Route::get('finance/categories',                       [AdminPlatformFinanceCategoryController::class, 'index']);
        Route::post('finance/categories',                      [AdminPlatformFinanceCategoryController::class, 'store']);
        Route::put('finance/categories/{category}',            [AdminPlatformFinanceCategoryController::class, 'update']);
        Route::delete('finance/categories/{category}',         [AdminPlatformFinanceCategoryController::class, 'destroy']);
    });
});
