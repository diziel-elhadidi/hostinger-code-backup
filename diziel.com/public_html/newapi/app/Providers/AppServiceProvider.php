<?php

namespace App\Providers;

use App\Enums\UserType;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Services\Sms\BroadnetHttpService;
use App\Services\Sms\BroadnetSmppService;
use App\Services\Sms\SmsServiceInterface;
use App\Services\Sms\TwilioService;
use App\Services\Sms\ZentraMsgService;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // Bind SMS Service Interface to the appropriate implementation
        $this->app->bind(SmsServiceInterface::class, function ($app) {
            $method = config('sms.default', 'http_api');

            return match ($method) {
                'zentra' => $app->make(ZentraMsgService::class),
                'twilio' => $app->make(TwilioService::class),
                'smpp' => $app->make(BroadnetSmppService::class),
                default => $app->make(BroadnetHttpService::class),
            };
        });
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Route::bind('permission', function (string $value) {
            $permission = Permission::findOrFail($value);
            $user = auth()->user();
            if ($user && $user->isOrganizationStaff()
                && (int) $permission->organization_id !== (int) $user->organization_id) {
                abort(404);
            }

            return $permission;
        });

        Route::bind('role', function (string $value) {
            $role = Role::findOrFail($value);
            $user = auth()->user();
            if ($user && $user->isOrganizationStaff()
                && (int) $role->organization_id !== (int) $user->organization_id) {
                abort(404);
            }

            return $role;
        });

        Route::bind('organizationAdmin', function (string $value) {
            $user = User::withTrashed()->whereKey($value)->firstOrFail();
            if ($user->type !== UserType::Admin) {
                abort(404);
            }
            $auth = auth()->user();
            if (! $auth) {
                abort(401);
            }
            if ($auth->isSuperAdmin()) {
                return $user;
            }
            if ($auth->isOrganizationStaff()
                && (int) $user->organization_id === (int) $auth->organization_id) {
                return $user;
            }
            abort(404);
        });
    }
}
