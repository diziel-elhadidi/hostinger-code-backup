<?php

namespace App\Listeners\Trip;

use App\Events\Trip\TripCompleted;
use App\Models\Driver;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\DB;

class UpdateDriverStatistics implements ShouldQueue
{
    use InteractsWithQueue;

    /**
     * Handle the event.
     *
     * Updates driver statistics when a trip is completed.
     */
    public function handle(TripCompleted $event): void
    {
        $driver = $event->trip->acceptedDriver;

        if (!$driver) {
            return;
        }

        DB::transaction(function () use ($driver) {
            $driver->increment('completed_rides');
            $driver->increment('total_rides');

            // Update total earnings if trip has a final price
            // This would need to be calculated based on the actual trip price
            // $driver->increment('total_earnings', $tripPrice);
        });
    }
}

