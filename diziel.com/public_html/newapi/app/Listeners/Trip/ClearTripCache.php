<?php

namespace App\Listeners\Trip;

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\Cache;

class ClearTripCache implements ShouldQueue
{
    use InteractsWithQueue;

    /**
     * Handle the event.
     *
     * Clears relevant cache entries when trip events occur.
     */
    public function handle(mixed $event): void
    {
        $trip = $event->trip;
        $tripId = $trip->id;
        $userId = $trip->user_id;
        $driverId = $trip->accepted_driver_id;

        // Clear trip-specific cache
        Cache::forget("trip:{$tripId}:full");

        // Clear user's trip list cache
        Cache::forget("trips:user:{$userId}");

        // Clear driver's trip list cache if driver exists
        if ($driverId) {
            Cache::forget("trips:driver:{$driverId}");
        }

        // Clear statistics cache
        Cache::forget("trips:stats:user:{$userId}");
        if ($driverId) {
            Cache::forget("trips:stats:driver:{$driverId}");
        }

        // If using cache tags (Redis), use this instead:
        // Cache::tags(["trips:user:{$userId}", "trips:driver:{$driverId}"])->flush();
    }
}

