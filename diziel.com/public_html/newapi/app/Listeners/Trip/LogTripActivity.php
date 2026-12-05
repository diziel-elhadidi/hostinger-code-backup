<?php

namespace App\Listeners\Trip;

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\Log;

class LogTripActivity implements ShouldQueue
{
    use InteractsWithQueue;

    /**
     * Handle the event.
     */
    public function handle(mixed $event): void
    {
        $eventName = class_basename($event);
        $tripId = $event->trip->id ?? null;
        $userId = $event->user->id ?? $event->driver->id ?? null;

        Log::info("Trip Activity: {$eventName}", [
            'trip_id' => $tripId,
            'user_id' => $userId,
            'trip_status' => $event->trip->status->value ?? null,
            'timestamp' => now()->toIso8601String(),
        ]);
    }
}

