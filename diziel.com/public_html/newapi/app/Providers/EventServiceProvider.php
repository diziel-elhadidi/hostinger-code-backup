<?php

namespace App\Providers;

use App\Events\Trip\TripAccepted;
use App\Events\Trip\TripCancelled;
use App\Events\Trip\TripCompleted;
use App\Events\Trip\TripCreated;
use App\Events\Trip\TripExclusiveWindowExpired;
use App\Events\Trip\TripOfferAccepted;
use App\Events\Trip\TripOfferCreated;
use App\Events\Trip\TripOfferRejected;
use App\Events\Trip\TripStarted;
use App\Events\Trip\TripUpdated;
use App\Listeners\Trip\ClearTripCache;
use App\Listeners\Trip\LogTripActivity;
use App\Listeners\Trip\SendTripNotifications;
use App\Listeners\Trip\SendTripToAllDriversAfterExclusiveWindow;
use App\Listeners\Trip\UpdateDriverStatistics;
use App\Listeners\Trip\UpdateUserStatistics;
use Illuminate\Foundation\Support\Providers\EventServiceProvider as ServiceProvider;

class EventServiceProvider extends ServiceProvider
{
    /**
     * The event to listener mappings for the application.
     *
     * @var array<class-string, array<int, class-string>>
     */
    protected $listen = [
        TripCreated::class => [
            LogTripActivity::class,
            SendTripNotifications::class,
            ClearTripCache::class,
        ],
        TripUpdated::class => [
            LogTripActivity::class,
            ClearTripCache::class,
        ],
        TripAccepted::class => [
            LogTripActivity::class,
            SendTripNotifications::class,
            ClearTripCache::class,
        ],
        TripStarted::class => [
            LogTripActivity::class,
            SendTripNotifications::class,
            ClearTripCache::class,
        ],
        TripCompleted::class => [
            LogTripActivity::class,
            SendTripNotifications::class,
            UpdateDriverStatistics::class,
            UpdateUserStatistics::class,
            ClearTripCache::class,
        ],
        TripCancelled::class => [
            LogTripActivity::class,
            SendTripNotifications::class,
            UpdateUserStatistics::class,
            ClearTripCache::class,
        ],
        TripOfferCreated::class => [
            LogTripActivity::class,
            SendTripNotifications::class,
        ],
        TripOfferAccepted::class => [
            LogTripActivity::class,
            SendTripNotifications::class,
        ],
        TripOfferRejected::class => [
            LogTripActivity::class,
            SendTripNotifications::class,
        ],
        TripExclusiveWindowExpired::class => [
            SendTripToAllDriversAfterExclusiveWindow::class,
            ClearTripCache::class,
        ],
    ];

    /**
     * Register any events for your application.
     */
    public function boot(): void
    {
        //
    }

    /**
     * Determine if events and listeners should be automatically discovered.
     */
    public function shouldDiscoverEvents(): bool
    {
        return false;
    }
}

