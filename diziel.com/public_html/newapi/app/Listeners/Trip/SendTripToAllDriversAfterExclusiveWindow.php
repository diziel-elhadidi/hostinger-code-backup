<?php

namespace App\Listeners\Trip;

use App\Events\Trip\TripExclusiveWindowExpired;
use App\Models\Driver;
use App\Services\Notification\FcmService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\App;

class SendTripToAllDriversAfterExclusiveWindow implements ShouldQueue
{
    use InteractsWithQueue;

    public function __construct(
        private readonly FcmService $fcmService
    ) {}

    /**
     * Handle the event.
     *
     * Sends FCM to all drivers (matching vehicle type) except the exclusive ones,
     * when the exclusive window expires.
     */
    public function handle(TripExclusiveWindowExpired $event): void
    {
        $trip = $event->trip;
        $exclusiveIds = $trip->exclusive_driver_ids ?? [];

        $drivers = Driver::with('user')
            ->where('status', \App\Enums\Driver\Status::Verified)
            ->where('availability_status', \App\Enums\Driver\AvailabilityStatus::Available)
            ->whereHas('vehicles', function ($q) use ($trip) {
                $q->verified()
                    ->active()
                    ->where('vehicle_type_id', $trip->vehicle_type_id);
            })
            ->when(! empty($exclusiveIds), fn ($q) => $q->whereNotIn('id', $exclusiveIds))
            ->get()
            ->map(fn ($driver) => $driver->user)
            ->filter(fn ($user) => $user && $user->fcm_token);

        if ($drivers->isEmpty()) {
            return;
        }

        $locale = App::getLocale();
        $title = $locale === 'ar' ? 'رحلة جديدة متاحة' : 'New Trip Available';
        $body = $locale === 'ar'
            ? "رحلة جديدة من {$trip->pickup_address} إلى {$trip->destination_address}"
            : "New trip from {$trip->pickup_address} to {$trip->destination_address}";

        $data = [
            'type' => 'trip_created',
            'trip_id' => (string) $trip->id,
            'status' => $trip->status->value,
            'pickup_address' => $trip->pickup_address,
            'destination_address' => $trip->destination_address,
        ];

        foreach ($drivers as $driver) {
            $this->fcmService->sendToUser($driver, $title, $body, $data);
        }
    }
}
