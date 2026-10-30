<?php

namespace App\Providers;

use App\Services\Sms\BroadnetHttpService;
use App\Services\Sms\BroadnetSmppService;
use App\Services\Sms\SmsServiceInterface;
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
        //
    }
}
