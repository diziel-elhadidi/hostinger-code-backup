<?php

namespace App\Providers;

use App\Models\Category;
use App\Models\Order;
use App\Models\Role;
use App\Models\User;
use App\Observers\CategoryObserver;
use App\Observers\OrderObserver;
use App\Policies\RolePolicy;
use App\Support\PdfArabicText;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;
use Illuminate\View\View as ViewInstance;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void {}

    public function boot(): void
    {
        View::composer(['pdf.invoice', 'pdf.orders', 'pdf.sales-report'], function (ViewInstance $view): void {
            $view->with(
                'pdfAr',
                static fn (?string $s): string => PdfArabicText::shape($s ?? '')
            );
        });

        Category::observe(CategoryObserver::class);
        Order::observe(OrderObserver::class);

        Gate::policy(Role::class, RolePolicy::class);

        Gate::before(function (User $user, string $ability): ?bool {
            // Super-admins bypass every gate.
            if ($user->is_super_admin) {
                return true;
            }

            if ($user->hasPermission($ability)) {
                return true;
            }

            return null;
        });

        RateLimiter::for('login', function (Request $request): Limit {
            return Limit::perMinute(5)
                ->by($request->input('email').'|'.$request->ip())
                ->response(function () {
                    return response()->json([
                        'message' => 'Too many login attempts. Please try again in 60 seconds.',
                    ], 429);
                });
        });

        DB::listen(function (QueryExecuted $query): void {
            if ($query->time < 200) {
                return;
            }

            $line = json_encode([
                'timestamp' => now()->toIso8601String(),
                'connection' => $query->connectionName,
                'time_ms' => $query->time,
                'sql' => $query->sql,
                'bindings' => $query->bindings,
            ], JSON_UNESCAPED_UNICODE).PHP_EOL;

            file_put_contents(storage_path('logs/slow-queries.log'), $line, FILE_APPEND);
        });
    }
}
