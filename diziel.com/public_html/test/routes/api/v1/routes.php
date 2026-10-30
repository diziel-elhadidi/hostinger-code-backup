<?php

use App\Http\Controllers\Ad\AdController;
use App\Http\Controllers\Admin\AdminTripPhotoController;
use App\Http\Controllers\Admin\PermissionController;
use App\Http\Controllers\Admin\RoleController;
use App\Http\Controllers\Admin\SettingsController;
use App\Http\Controllers\Admin\StatisticsController;
use App\Http\Controllers\Admin\UserRoleController;
use App\Http\Controllers\Auth\AuthController;
use App\Http\Controllers\Complaint\ComplaintController;
use App\Http\Controllers\Driver\AuthController as DriverAuthController;
use App\Http\Controllers\Driver\DriverController;
use App\Http\Controllers\Driver\DriverDocumentController;
use App\Http\Controllers\Notification\NotificationController;
use App\Http\Controllers\Payment\CouponController;
use App\Http\Controllers\Payment\PaymentController;
use App\Http\Controllers\Payment\TransactionController;
use App\Http\Controllers\Payment\WalletController;
use App\Http\Controllers\Rating\RatingController;
use App\Http\Controllers\Trip\MessageController;
use App\Http\Controllers\Trip\SegmentController;
use App\Http\Controllers\Trip\TripController;
use App\Http\Controllers\Trip\TripOfferController;
use App\Http\Controllers\Trip\TripPhotoController;
use App\Http\Controllers\User\UserController;
use App\Http\Controllers\Vehicle\VehicleController;
use App\Http\Controllers\Vehicle\VehicleTypeController;
use App\Http\Controllers\WeightUnitController;
use App\Http\Controllers\GovernorateController;
use App\Http\Controllers\Store\OrderController;
use App\Http\Controllers\Store\ProductController;
use App\Http\Controllers\Swimmer\SwimmerController;
use App\Http\Controllers\BroadcastingController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API v1 Routes
|--------------------------------------------------------------------------
|
| All API routes for version 1 of the API.
| These routes are loaded by the RouteServiceProvider within a group which
| is assigned the "api" middleware group.
|
*/

// Authentication Routes
Route::prefix('auth')->group(function (): void {
    // Public routes with rate limiting
    Route::post('/login', [AuthController::class, 'login'])
        ->middleware('throttle:5,1')
        ->name('v1.auth.login');
    Route::post('/send-otp', [AuthController::class, 'sendOtp'])
        ->middleware('throttle:5,1')
        ->name('v1.auth.send-otp');
    Route::post('/verify-otp', [AuthController::class, 'verifyOtp'])
        ->middleware('throttle:5,1')
        ->name('v1.auth.verify-otp');
    Route::post('/register', [AuthController::class, 'register'])
        ->middleware('throttle:5,1')
        ->name('v1.auth.register');

    // Protected routes
    Route::middleware(['auth', 'throttle:60,1'])->group(function (): void {
        Route::post('/logout', [AuthController::class, 'logout'])->name('v1.auth.logout');
        Route::get('/me', [AuthController::class, 'me'])->name('v1.auth.me');
        Route::post('/fcm-token', [AuthController::class, 'updateFcmToken'])->name('v1.auth.fcm-token');
    });
});

// Driver Authentication Routes (with rate limiting)
Route::prefix('driver')->group(function (): void {
    // Public routes with rate limiting
    Route::post('/login', [DriverAuthController::class, 'login'])
        ->middleware('throttle:5,1')
        ->name('v1.driver.login');
    Route::post('/send-otp', [DriverAuthController::class, 'sendOtp'])
        ->middleware('throttle:5,1')
        ->name('v1.driver.send-otp');
    Route::post('/verify-otp', [DriverAuthController::class, 'verifyOtp'])
        ->middleware('throttle:5,1')
        ->name('v1.driver.verify-otp');
    Route::post('/register', [DriverAuthController::class, 'register'])
        ->middleware('throttle:3,1')
        ->name('v1.driver.register');

    // Protected routes
    Route::middleware(['auth', 'throttle:60,1'])->group(function (): void {
        Route::post('/logout', [DriverAuthController::class, 'logout'])->name('v1.driver.logout');
        Route::get('/me', [DriverAuthController::class, 'me'])->name('v1.driver.me');
        Route::post('/fcm-token', [DriverAuthController::class, 'updateFcmToken'])->name('v1.driver.fcm-token');
    });
});

// User Management Routes
Route::middleware(['auth', 'throttle:60,1'])->group(function (): void {
    // SuperAdmin only routes
    Route::get('/users', [UserController::class, 'index'])->middleware('superAdmin')->name('v1.users.index');
    Route::post('/users', [UserController::class, 'store'])->middleware('superAdmin')->name('v1.users.store');
    Route::get('/users/{user}', [UserController::class, 'show'])->middleware('superAdmin')->name('v1.users.show');
    Route::delete('/users/{user}', [UserController::class, 'destroy'])->middleware('superAdmin')->name('v1.users.destroy');

    // Update routes - accessible by authenticated users (authorization handled in UpdateUserRequest)
    Route::post('/users/{user}', [UserController::class, 'update'])->name('v1.users.update.post'); // For file uploads
});

// Driver Management Routes
Route::middleware(['auth', 'throttle:60,1'])->group(function (): void {
    // SuperAdmin only routes
    Route::get('/drivers', [DriverController::class, 'index'])->middleware('superAdmin')->name('v1.drivers.index');
    Route::post('/drivers', [DriverController::class, 'store'])->middleware('superAdmin')->name('v1.drivers.store');
    Route::post('/drivers/import', [DriverController::class, 'import'])->middleware('superAdmin')->name('v1.drivers.import');
    Route::get('/drivers/{driver}', [DriverController::class, 'show'])->middleware('superAdmin')->name('v1.drivers.show');
    Route::delete('/drivers/{driver}', [DriverController::class, 'destroy'])->middleware('superAdmin')->name('v1.drivers.destroy');

    // Routes that allow drivers to manage their own profile (authorization checked in FormRequest)
    Route::post('/drivers/{driver}', [DriverController::class, 'update'])->name('v1.drivers.update');

    // Driver Documents Routes (authorization checked in FormRequest - drivers can manage their own documents)
    Route::prefix('drivers/{driver}/documents')->group(function (): void {
        Route::get('/', [DriverDocumentController::class, 'index'])->name('v1.drivers.documents.index');
        Route::post('/', [DriverDocumentController::class, 'store'])->name('v1.drivers.documents.store');
        Route::get('/{document}', [DriverDocumentController::class, 'show'])->name('v1.drivers.documents.show');
        Route::put('/{document}', [DriverDocumentController::class, 'update'])->name('v1.drivers.documents.update');
        Route::delete('/{document}', [DriverDocumentController::class, 'destroy'])->name('v1.drivers.documents.destroy');
        Route::post('/{document}/verify', [DriverDocumentController::class, 'verify'])->middleware('superAdmin')->name('v1.drivers.documents.verify');
        Route::get('/{document}/download', [DriverDocumentController::class, 'download'])->name('v1.drivers.documents.download');
    });

    // Driver Vehicles Routes (authorization checked in FormRequest - drivers can manage their own vehicles)
    Route::prefix('drivers/{driver}/vehicles')->group(function (): void {
        Route::get('/', [VehicleController::class, 'indexByDriver'])->name('v1.drivers.vehicles.index');
    });
});

// Vehicle Management Routes
Route::middleware(['auth', 'throttle:60,1'])->group(function (): void {
    // Routes that allow drivers to manage their own vehicles (authorization checked in FormRequest)
    Route::get('/vehicles', [VehicleController::class, 'index'])->name('v1.vehicles.index');
    Route::get('/vehicles/composite', [VehicleController::class, 'indexComposite'])->name('v1.vehicles.composite');
    Route::get('/vehicles/composite/{vehicle}', [VehicleController::class, 'showComposite'])->name('v1.vehicles.composite.show');
    Route::get('/vehicles/heads', [VehicleController::class, 'heads'])->name('v1.vehicles.heads');
    Route::get('/vehicles/trailers', [VehicleController::class, 'trailers'])->name('v1.vehicles.trailers');
    Route::post('/vehicles', [VehicleController::class, 'store'])->name('v1.vehicles.store');
    Route::post('/vehicles/import', [VehicleController::class, 'import'])->middleware('superAdmin')->name('v1.vehicles.import');
    Route::get('/vehicles/{vehicle}', [VehicleController::class, 'show'])->name('v1.vehicles.show');
    Route::put('/vehicles/{vehicle}', [VehicleController::class, 'update'])->name('v1.vehicles.update');
    Route::put('/vehicles/composite/{vehicle}', [VehicleController::class, 'updateComposite'])->name('v1.vehicles.composite.update');
    Route::delete('/vehicles/{vehicle}', [VehicleController::class, 'destroy'])->name('v1.vehicles.destroy');
    Route::delete('/vehicles/composite/{vehicle}', [VehicleController::class, 'destroyComposite'])->name('v1.vehicles.composite.destroy');
    Route::post('/vehicles/{vehicle}/verify', [VehicleController::class, 'verify'])->middleware('superAdmin')->name('v1.vehicles.verify');
    Route::post('/vehicles/{vehicle}/set-primary', [VehicleController::class, 'setPrimary'])->name('v1.vehicles.set-primary');

    // Vehicle Types Routes
    Route::get('/vehicle-types', [VehicleTypeController::class, 'index'])->name('v1.vehicle-types.index');
    Route::get('/vehicle-types/active', [VehicleTypeController::class, 'active'])->name('v1.vehicle-types.active');
    Route::get('/vehicle-types/{vehicleType}', [VehicleTypeController::class, 'show'])->name('v1.vehicle-types.show');
    Route::post('/vehicle-types', [VehicleTypeController::class, 'store'])->middleware('superAdmin')->name('v1.vehicle-types.store');

    // Weight Units Routes (reference data for trip creation)
    Route::get('/weight-units', [WeightUnitController::class, 'index'])->name('v1.weight-units.index');
    Route::get('/weight-units/active', [WeightUnitController::class, 'active'])->name('v1.weight-units.active');
    Route::get('/weight-units/{weightUnit}', [WeightUnitController::class, 'show'])->name('v1.weight-units.show');
    Route::put('/vehicle-types/{vehicleType}', [VehicleTypeController::class, 'update'])->middleware('superAdmin')->name('v1.vehicle-types.update');
    Route::delete('/vehicle-types/{vehicleType}', [VehicleTypeController::class, 'destroy'])->middleware('superAdmin')->name('v1.vehicle-types.destroy');
});

// Trip Management Routes
Route::middleware(['auth', 'throttle:60,1'])->group(function (): void {
    Route::get('/trips', [TripController::class, 'index'])->name('v1.trips.index');
    Route::get('/trips/available', [TripController::class, 'availableForDriver'])->name('v1.trips.available');
    Route::post('/trips', [TripController::class, 'store'])->name('v1.trips.store');
    Route::get('/trips/{trip}', [TripController::class, 'show'])->name('v1.trips.show');
    Route::put('/trips/{trip}', [TripController::class, 'update'])->name('v1.trips.update');
    Route::delete('/trips/{trip}', [TripController::class, 'destroy'])->name('v1.trips.destroy');
    Route::post('/trips/{trip}/accept-offer', [TripController::class, 'acceptOffer'])->name('v1.trips.accept-offer');
    Route::post('/trips/{trip}/start', [TripController::class, 'start'])->name('v1.trips.start');
    Route::post('/trips/{trip}/move-to-loading', [TripController::class, 'moveToLoading'])->name('v1.trips.move-to-loading');
    Route::post('/trips/{trip}/move-to-aging', [TripController::class, 'moveToAging'])->name('v1.trips.move-to-aging');
    Route::post('/trips/{trip}/complete', [TripController::class, 'complete'])->name('v1.trips.complete');
    Route::post('/trips/{trip}/cancel', [TripController::class, 'cancel'])->name('v1.trips.cancel');

    // Trip Segment Routes (split shipments)
    Route::prefix('trips/{trip}/segments')->group(function (): void {
        Route::get('/', [SegmentController::class, 'index'])->name('v1.trips.segments.index');
        Route::post('/{tripSegment}/start', [SegmentController::class, 'start'])->name('v1.trips.segments.start');
        Route::post('/{tripSegment}/move-to-loading', [SegmentController::class, 'moveToLoading'])->name('v1.trips.segments.move-to-loading');
        Route::post('/{tripSegment}/move-to-aging', [SegmentController::class, 'moveToAging'])->name('v1.trips.segments.move-to-aging');
        Route::post('/{tripSegment}/complete', [SegmentController::class, 'complete'])->name('v1.trips.segments.complete');
    });

    // Trip Offer Routes
    Route::prefix('trips/{trip}/offers')->group(function (): void {
        Route::get('/', [TripOfferController::class, 'index'])->name('v1.trips.offers.index');
        Route::post('/', [TripOfferController::class, 'store'])->name('v1.trips.offers.store');
        Route::get('/{offer}', [TripOfferController::class, 'show'])->name('v1.trips.offers.show');
        Route::put('/{offer}', [TripOfferController::class, 'update'])->name('v1.trips.offers.update');
        Route::delete('/{offer}', [TripOfferController::class, 'destroy'])->name('v1.trips.offers.destroy');
        Route::post('/{offer}/withdraw', [TripOfferController::class, 'withdraw'])->name('v1.trips.offers.withdraw');
    });

    // Rating Routes
    Route::get('/trips/{trip}/ratings', [RatingController::class, 'getTripRatings'])->name('v1.trips.ratings.index');
    Route::get('/trips/{trip}/can-rate', [RatingController::class, 'canRate'])->name('v1.trips.can-rate');
    Route::post('/trips/{trip}/ratings', [RatingController::class, 'store'])->name('v1.trips.ratings.store');
    Route::get('/drivers/{driver}/ratings', [RatingController::class, 'getDriverRatings'])->name('v1.drivers.ratings.index');
    Route::get('/users/{user}/ratings', [RatingController::class, 'getUserRatings'])->name('v1.users.ratings.index');

    // Trip Payment Routes
    Route::post('/trips/{trip}/apply-coupon', [CouponController::class, 'apply'])->name('v1.trips.apply-coupon');
    Route::get('/trips/{trip}/transaction', [TransactionController::class, 'getTripTransaction'])->name('v1.trips.transaction');

    // Trip Message Routes
    Route::prefix('trips/{trip}/messages')->group(function (): void {
        Route::get('/', [MessageController::class, 'index'])->name('v1.trips.messages.index');
        Route::post('/', [MessageController::class, 'store'])->name('v1.trips.messages.store');
        Route::post('/mark-read', [MessageController::class, 'markAsRead'])->name('v1.trips.messages.mark-read');
        Route::get('/unread-count', [MessageController::class, 'unreadCount'])->name('v1.trips.messages.unread-count');
    });

    // Trip Photo Routes
    Route::prefix('trips/{trip}/photos')->group(function (): void {
        Route::get('/', [TripPhotoController::class, 'index'])->name('v1.trips.photos.index');
        Route::post('/', [TripPhotoController::class, 'store'])->name('v1.trips.photos.store');
        Route::delete('/{photo}', [TripPhotoController::class, 'destroy'])->name('v1.trips.photos.destroy');
    });
});

// Complaint Routes
Route::middleware(['auth', 'throttle:60,1'])->group(function (): void {
    Route::get('/complaints', [ComplaintController::class, 'index'])->name('v1.complaints.index');
    Route::post('/complaints', [ComplaintController::class, 'store'])->name('v1.complaints.store');
    Route::get('/complaints/{complaint}', [ComplaintController::class, 'show'])->name('v1.complaints.show');
    Route::put('/complaints/{complaint}', [ComplaintController::class, 'update'])->name('v1.complaints.update');
    Route::delete('/complaints/{complaint}', [ComplaintController::class, 'destroy'])->name('v1.complaints.destroy');

    // Admin routes
    Route::prefix('admin')->middleware('superAdmin')->group(function (): void {
        Route::post('/complaints/{complaint}/resolve', [ComplaintController::class, 'resolve'])->name('v1.admin.complaints.resolve');
    });
});

// Coupon Routes
Route::middleware(['auth', 'throttle:60,1'])->group(function (): void {
    // Public coupon routes
    Route::get('/coupons', [CouponController::class, 'index'])->name('v1.coupons.index');
    Route::post('/coupons/validate', [CouponController::class, 'validate'])->name('v1.coupons.validate');

    // Admin coupon routes
    Route::prefix('admin')->middleware('superAdmin')->group(function (): void {
        Route::get('/coupons', [CouponController::class, 'adminIndex'])->name('v1.admin.coupons.index');
        Route::post('/coupons', [CouponController::class, 'store'])->name('v1.admin.coupons.store');
        Route::get('/coupons/{coupon}', [CouponController::class, 'show'])->name('v1.admin.coupons.show');
        Route::put('/coupons/{coupon}', [CouponController::class, 'update'])->name('v1.admin.coupons.update');
        Route::delete('/coupons/{coupon}', [CouponController::class, 'destroy'])->name('v1.admin.coupons.destroy');

        // Settings routes
        Route::get('/settings', [SettingsController::class, 'index'])->name('v1.admin.settings.index');
        Route::get('/settings/platform-fee-percentage', [SettingsController::class, 'getPlatformFeePercentage'])->name('v1.admin.settings.platform-fee-percentage.get');
        Route::put('/settings/platform-fee-percentage', [SettingsController::class, 'updatePlatformFeePercentage'])->name('v1.admin.settings.platform-fee-percentage.update');
        Route::get('/settings/max-driver-debt-limit', [SettingsController::class, 'getMaxDriverDebtLimit'])->name('v1.admin.settings.max-driver-debt-limit.get');
        Route::put('/settings/max-driver-debt-limit', [SettingsController::class, 'updateMaxDriverDebtLimit'])->name('v1.admin.settings.max-driver-debt-limit.update');
        Route::get('/settings/{key}', [SettingsController::class, 'show'])->name('v1.admin.settings.show');

        // Driver Wallet routes
        Route::get('/drivers/{driver}/wallet', [\App\Http\Controllers\Admin\DriverWalletController::class, 'show'])->name('v1.admin.drivers.wallet.show');
        Route::post('/drivers/{driver}/wallet/deposit', [\App\Http\Controllers\Admin\DriverWalletController::class, 'deposit'])->name('v1.admin.drivers.wallet.deposit');

        // Roles routes
        Route::apiResource('roles', RoleController::class)->names([
            'index' => 'v1.admin.roles.index',
            'store' => 'v1.admin.roles.store',
            'show' => 'v1.admin.roles.show',
            'update' => 'v1.admin.roles.update',
            'destroy' => 'v1.admin.roles.destroy',
        ]);
        Route::get('/roles/{role}/permissions', [RoleController::class, 'permissions'])->name('v1.admin.roles.permissions');
        Route::post('/roles/{role}/permissions', [RoleController::class, 'assignPermissions'])->name('v1.admin.roles.assign-permissions');
        Route::get('/roles/{role}/users', [RoleController::class, 'users'])->name('v1.admin.roles.users');

        // Permissions routes
        Route::apiResource('permissions', PermissionController::class)->names([
            'index' => 'v1.admin.permissions.index',
            'store' => 'v1.admin.permissions.store',
            'show' => 'v1.admin.permissions.show',
            'update' => 'v1.admin.permissions.update',
            'destroy' => 'v1.admin.permissions.destroy',
        ]);
        Route::get('/permissions/{permission}/roles', [PermissionController::class, 'roles'])->name('v1.admin.permissions.roles');
        Route::get('/permissions/groups/list', [PermissionController::class, 'groups'])->name('v1.admin.permissions.groups');

        // User Roles routes
        Route::prefix('users/{user}/roles')->group(function (): void {
            Route::get('/', [UserRoleController::class, 'getUserRoles'])->name('v1.admin.users.roles.index');
            Route::get('/permissions', [UserRoleController::class, 'getUserPermissions'])->name('v1.admin.users.roles.permissions');
            Route::post('/', [UserRoleController::class, 'assignRole'])->name('v1.admin.users.roles.assign');
            Route::put('/', [UserRoleController::class, 'syncRoles'])->name('v1.admin.users.roles.sync');
            Route::delete('/{role}', [UserRoleController::class, 'removeRole'])->name('v1.admin.users.roles.remove');
            Route::get('/check-role/{roleSlug}', [UserRoleController::class, 'checkRole'])->name('v1.admin.users.roles.check-role');
        });
        Route::get('/users/{user}/permissions/check/{permissionSlug}', [UserRoleController::class, 'checkPermission'])->name('v1.admin.users.permissions.check');

        // Trip Photos routes
        Route::prefix('trips/{trip}/photos')->group(function (): void {
            Route::get('/', [AdminTripPhotoController::class, 'index'])->name('v1.admin.trips.photos.index');
            Route::post('/', [AdminTripPhotoController::class, 'store'])->name('v1.admin.trips.photos.store');
            Route::delete('/{photo}', [AdminTripPhotoController::class, 'destroy'])->name('v1.admin.trips.photos.destroy');
        });
    });
});

// Ad Routes

// Governorate Routes
Route::middleware(["throttle:60,1"])->group(function (): void {
    Route::get("/governorates", [GovernorateController::class, "index"])->name("v1.governorates.index");
});
Route::middleware(['throttle:60,1'])->group(function (): void {
    // Public ad routes
    Route::get('/ads', [AdController::class, 'index'])->name('v1.ads.index');

    // Admin ad routes
    Route::middleware(['auth', 'superAdmin'])->prefix('admin')->group(function (): void {
        Route::get('/ads', [AdController::class, 'adminIndex'])->name('v1.admin.ads.index');
        Route::post('/ads', [AdController::class, 'store'])->name('v1.admin.ads.store');
        Route::get('/ads/{ad}', [AdController::class, 'show'])->name('v1.admin.ads.show');
        // POST route for file uploads (with _method=PUT for method spoofing)
        Route::post('/ads/{ad}', [AdController::class, 'update'])->name('v1.admin.ads.update.post');
        // PUT route for regular updates
        Route::put('/ads/{ad}', [AdController::class, 'update'])->name('v1.admin.ads.update');
        Route::delete('/ads/{ad}', [AdController::class, 'destroy'])->name('v1.admin.ads.destroy');
    });
});

// Payment Routes
Route::middleware(['auth', 'throttle:60,1'])->group(function (): void {
    Route::post('/payments/initiate', [PaymentController::class, 'initiate'])->name('v1.payments.initiate');
    Route::get('/payments/{id}/status', [PaymentController::class, 'status'])->name('v1.payments.status');
    Route::get('/payments/gateway-transactions', [PaymentController::class, 'gatewayTransactions'])->name('v1.payments.gateway-transactions');
});

// Payment Callback (no auth required - redirect from payment gateway)
Route::get('/payments/callback/{transaction}', [PaymentController::class, 'callback'])
    ->name('payment.callback')
    ->middleware('throttle:60,1');

// Payment Webhooks (no auth required, but should verify signature)
Route::post('/payments/webhook/{gateway}', [PaymentController::class, 'webhook'])
    ->name('payment.webhook')
    ->middleware('throttle:120,1'); // Higher limit for webhooks

// Transaction Routes
Route::middleware(['auth', 'throttle:60,1'])->group(function (): void {
    Route::get('/transactions', [TransactionController::class, 'index'])->name('v1.transactions.index');
    Route::get('/transactions/{transaction}', [TransactionController::class, 'show'])->name('v1.transactions.show');
    Route::post('/transactions/{transaction}/retry', [TransactionController::class, 'retry'])->name('v1.transactions.retry');
});

// Wallet Routes (Driver only)
Route::middleware(['auth', 'throttle:60,1'])->group(function (): void {
    Route::get('/drivers/wallet', [WalletController::class, 'show'])->name('v1.drivers.wallet.show');
    Route::get('/drivers/wallet/transactions', [WalletController::class, 'transactions'])->name('v1.drivers.wallet.transactions');
    Route::post('/drivers/wallet/withdraw', [WalletController::class, 'withdraw'])->name('v1.drivers.wallet.withdraw');
});

// User Notification Routes (for users and drivers)
Route::middleware(['auth', 'throttle:60,1'])->prefix('notifications')->group(function (): void {
    Route::get('/', [NotificationController::class, 'userNotifications'])->name('v1.notifications.index');
    Route::post('/{id}/mark-as-read', [NotificationController::class, 'markAsRead'])->name('v1.notifications.mark-as-read');
    Route::post('/mark-all-as-read', [NotificationController::class, 'markAllAsRead'])->name('v1.notifications.mark-all-as-read');
});

// Notification Routes (Admin only)
Route::middleware(['auth', 'superAdmin', 'throttle:60,1'])->prefix('admin/notifications')->group(function (): void {
    Route::get('/', [NotificationController::class, 'index'])->name('v1.admin.notifications.index');
    Route::get('/{notification}', [NotificationController::class, 'show'])->name('v1.admin.notifications.show');
    Route::post('/send', [NotificationController::class, 'send'])->name('v1.admin.notifications.send');
    Route::post('/test', [NotificationController::class, 'test'])->name('v1.admin.notifications.test');
});

// Statistics Routes (Admin only)
Route::middleware(['auth', 'superAdmin', 'throttle:60,1'])->prefix('admin')->group(function (): void {
    Route::get('/statistics', [StatisticsController::class, 'index'])->name('v1.admin.statistics.index');
});

// Store (Products & Orders) Routes
Route::middleware(['throttle:60,1'])->group(function (): void {
    // Public product routes (for app - list active products, view product details)
    Route::get('/products', [ProductController::class, 'index'])->name('v1.products.index');
    Route::get('/products/{product}', [ProductController::class, 'show'])->name('v1.products.show');

    // User order routes (auth required)
    Route::middleware(['auth'])->group(function (): void {
        Route::post('/orders', [OrderController::class, 'store'])->name('v1.orders.store');
        Route::get('/orders/my', [OrderController::class, 'myOrders'])->name('v1.orders.my');
        Route::get('/orders/{order}', [OrderController::class, 'show'])->name('v1.orders.show');
        Route::post('/orders/{order}/cancel', [OrderController::class, 'cancel'])->name('v1.orders.cancel');
    });

    // Admin store routes
    Route::middleware(['auth', 'superAdmin'])->prefix('admin')->group(function (): void {
        Route::get('/products', [ProductController::class, 'adminIndex'])->name('v1.admin.products.index');
        Route::post('/products', [ProductController::class, 'store'])->name('v1.admin.products.store');
        Route::get('/products/{product}', [ProductController::class, 'show'])->name('v1.admin.products.show');
        Route::put('/products/{product}', [ProductController::class, 'update'])->name('v1.admin.products.update');
        Route::post('/products/{product}', [ProductController::class, 'update'])->name('v1.admin.products.update.post');
        Route::delete('/products/{product}', [ProductController::class, 'destroy'])->name('v1.admin.products.destroy');
        Route::get('/orders', [OrderController::class, 'adminIndex'])->name('v1.admin.orders.index');
        Route::get('/orders/{order}', [OrderController::class, 'show'])->name('v1.admin.orders.show');
        Route::put('/orders/{order}/status', [OrderController::class, 'updateStatus'])->name('v1.admin.orders.update-status');
    });
});

// Swimmer Routes
Route::middleware(['auth', 'throttle:60,1'])->prefix('swimmers')->group(function (): void {
    Route::post('/import', [SwimmerController::class, 'import'])->name('v1.swimmers.import');
});

// Broadcasting Authentication Route (for real-time chat)
// This route is required for private channel authentication
Route::post('/broadcasting/auth', [BroadcastingController::class, 'auth'])
    ->middleware(['auth', 'throttle:60,1'])
    ->name('v1.broadcasting.auth');
