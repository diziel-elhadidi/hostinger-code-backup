<?php

namespace App\Listeners\Trip;

use App\Events\Trip\TripCompleted;
use App\Events\Trip\TripCancelled;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\DB;

class UpdateUserStatistics implements ShouldQueue
{
    use InteractsWithQueue;

    /**
     * Handle the event.
     */
    public function handle(mixed $event): void
    {
        if ($event instanceof TripCompleted) {
            $user = $event->trip->user;

            DB::transaction(function () use ($user) {
                // Update user trip statistics if needed
                // This is a placeholder for future user statistics tracking
            });
        } elseif ($event instanceof TripCancelled) {
            $user = $event->trip->user;

            DB::transaction(function () use ($user) {
                // Update user cancellation statistics if needed
                // This is a placeholder for future user statistics tracking
            });
        }
    }
}

