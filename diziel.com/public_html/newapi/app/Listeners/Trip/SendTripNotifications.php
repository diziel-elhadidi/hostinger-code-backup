<?php

namespace App\Listeners\Trip;

use App\Events\Trip\TripAccepted;
use App\Events\Trip\TripCancelled;
use App\Events\Trip\TripCompleted;
use App\Events\Trip\TripCreated;
use App\Events\Trip\TripOfferAccepted;
use App\Events\Trip\TripOfferCreated;
use App\Events\Trip\TripOfferRejected;
use App\Events\Trip\TripStarted;
use App\Services\Notification\FcmService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\App;

class SendTripNotifications implements ShouldQueue
{
    use InteractsWithQueue;

    public function __construct(
        private readonly FcmService $fcmService
    ) {}

    /**
     * Handle the event.
     *
     * Sends FCM push notifications when trip events occur.
     */
    public function handle(mixed $event): void
    {
        $locale = App::getLocale();

        if ($event instanceof TripCreated) {
            $trip = $event->trip;

            // Exclusive window: only notify selected org drivers during the window
            if ($trip->isExclusiveWindowActive()) {
                $exclusiveIds = $trip->exclusive_driver_ids ?? [];
                $drivers = \App\Models\Driver::with('user')
                    ->whereIn('id', $exclusiveIds)
                    ->where('status', \App\Enums\Driver\Status::Verified)
                    ->where('availability_status', \App\Enums\Driver\AvailabilityStatus::Available)
                    ->get()
                    ->map(fn ($driver) => $driver->user)
                    ->filter(fn ($user) => $user && $user->fcm_token);
            } else {
                // Notify all available drivers about new trip
                $drivers = \App\Models\Driver::with('user')
                    ->where('status', \App\Enums\Driver\Status::Verified)
                    ->where('availability_status', \App\Enums\Driver\AvailabilityStatus::Available)
                    ->get()
                    ->map(fn ($driver) => $driver->user)
                    ->filter(fn ($user) => $user && $user->fcm_token);
            }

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

            // Notify trip owner
            if ($trip->user && $trip->user->fcm_token) {
                $userTitle = $locale === 'ar' ? 'تم إنشاء الرحلة بنجاح' : 'Trip Created Successfully';
                $userBody = $locale === 'ar'
                    ? "تم إنشاء رحلتك من {$trip->pickup_address} إلى {$trip->destination_address}"
                    : "Your trip from {$trip->pickup_address} to {$trip->destination_address} has been created";
                $this->fcmService->sendToUser($trip->user, $userTitle, $userBody, $data);
            }
        } elseif ($event instanceof TripAccepted) {
            // Notify trip owner
            if ($event->trip->user && $event->trip->user->fcm_token) {
                $driverName = $event->offer->driver->user->name ?? 'Driver';
                $title = $locale === 'ar' ? 'تم قبول رحلتك' : 'Your Trip Was Accepted';
                $body = $locale === 'ar'
                    ? "تم قبول رحلتك من قبل السائق {$driverName}"
                    : "Your trip has been accepted by driver {$driverName}";

                $data = [
                    'type' => 'trip_accepted',
                    'trip_id' => (string) $event->trip->id,
                    'offer_id' => (string) $event->offer->id,
                    'status' => $event->trip->status->value,
                    'driver_id' => (string) $event->offer->driver_id,
                ];

                $this->fcmService->sendToUser($event->trip->user, $title, $body, $data);
            }

            // Notify driver
            if ($event->offer->driver && $event->offer->driver->user && $event->offer->driver->user->fcm_token) {
                $driverTitle = $locale === 'ar' ? 'تم قبول عرضك' : 'Your Offer Was Accepted';
                $driverBody = $locale === 'ar'
                    ? "تم قبول عرضك على الرحلة من {$event->trip->pickup_address}"
                    : "Your offer for the trip from {$event->trip->pickup_address} has been accepted";

                $driverData = [
                    'type' => 'trip_accepted',
                    'trip_id' => (string) $event->trip->id,
                    'offer_id' => (string) $event->offer->id,
                    'status' => $event->trip->status->value,
                ];

                $this->fcmService->sendToUser($event->offer->driver->user, $driverTitle, $driverBody, $driverData);
            }
        } elseif ($event instanceof TripStarted) {
            $title = $locale === 'ar' ? 'تم بدء الرحلة' : 'Trip Started';
            $body = $locale === 'ar'
                ? "تم بدء رحلتك من {$event->trip->pickup_address}"
                : "Your trip from {$event->trip->pickup_address} has started";

            $data = [
                'type' => 'trip_started',
                'trip_id' => (string) $event->trip->id,
                'status' => $event->trip->status->value,
                'pickup_address' => $event->trip->pickup_address,
            ];

            // Notify trip owner
            if ($event->trip->user && $event->trip->user->fcm_token) {
                $this->fcmService->sendToUser($event->trip->user, $title, $body, $data);
            }

            // Notify driver
            if ($event->trip->acceptedDriver && $event->trip->acceptedDriver->user && $event->trip->acceptedDriver->user->fcm_token) {
                $this->fcmService->sendToUser($event->trip->acceptedDriver->user, $title, $body, $data);
            }
        } elseif ($event instanceof TripCompleted) {
            $title = $locale === 'ar' ? 'تم إكمال الرحلة' : 'Trip Completed';
            $body = $locale === 'ar'
                ? 'تم إكمال رحلتك بنجاح. يمكنك تقييم السائق الآن'
                : 'Your trip has been completed successfully. You can now rate the driver';

            $data = [
                'type' => 'trip_completed',
                'trip_id' => (string) $event->trip->id,
                'status' => $event->trip->status->value,
                'destination_address' => $event->trip->destination_address,
            ];

            // Notify trip owner
            if ($event->trip->user && $event->trip->user->fcm_token) {
                $this->fcmService->sendToUser($event->trip->user, $title, $body, $data);
            }

            // Notify driver
            if ($event->driver && $event->driver->fcm_token) {
                $this->fcmService->sendToUser($event->driver, $title, $body, $data);
            }
        } elseif ($event instanceof TripCancelled) {
            $reasonText = $event->reason ? " ({$event->reason})" : '';
            $title = $locale === 'ar' ? 'تم إلغاء الرحلة' : 'Trip Cancelled';
            $body = $locale === 'ar'
                ? "تم إلغاء رحلتك من {$event->trip->pickup_address}{$reasonText}"
                : "Your trip from {$event->trip->pickup_address} has been cancelled{$reasonText}";

            $data = [
                'type' => 'trip_cancelled',
                'trip_id' => (string) $event->trip->id,
                'status' => $event->trip->status->value,
                'reason' => $event->reason,
            ];

            // Notify trip owner
            if ($event->trip->user && $event->trip->user->fcm_token) {
                $this->fcmService->sendToUser($event->trip->user, $title, $body, $data);
            }

            // Notify driver if trip was accepted
            if ($event->trip->acceptedDriver && $event->trip->acceptedDriver->user && $event->trip->acceptedDriver->user->fcm_token) {
                $this->fcmService->sendToUser($event->trip->acceptedDriver->user, $title, $body, $data);
            }
        } elseif ($event instanceof TripOfferCreated) {
            // Notify trip owner about new offer
            if ($event->trip->user && $event->trip->user->fcm_token) {
                $driverName = $event->offer->driver->user->name ?? 'Driver';
                $price = number_format($event->offer->offered_price, 2);
                $title = $locale === 'ar' ? 'عرض جديد على رحلتك' : 'New Offer on Your Trip';
                $body = $locale === 'ar'
                    ? "عرض جديد من السائق {$driverName} بسعر {$price}"
                    : "New offer from driver {$driverName} for {$price}";

                $data = [
                    'type' => 'trip_offer_created',
                    'trip_id' => (string) $event->trip->id,
                    'offer_id' => (string) $event->offer->id,
                    'driver_id' => (string) $event->offer->driver_id,
                    'offered_price' => (string) $event->offer->offered_price,
                ];

                $this->fcmService->sendToUser($event->trip->user, $title, $body, $data);
            }
        } elseif ($event instanceof TripOfferAccepted) {
            // Notify driver that their offer was accepted
            if ($event->offer->driver && $event->offer->driver->user && $event->offer->driver->user->fcm_token) {
                $title = $locale === 'ar' ? 'تم قبول عرضك' : 'Your Offer Was Accepted';
                $body = $locale === 'ar'
                    ? "تم قبول عرضك على الرحلة من {$event->trip->pickup_address} إلى {$event->trip->destination_address}"
                    : "Your offer for the trip from {$event->trip->pickup_address} to {$event->trip->destination_address} has been accepted";

                $data = [
                    'type' => 'trip_offer_accepted',
                    'trip_id' => (string) $event->trip->id,
                    'offer_id' => (string) $event->offer->id,
                    'status' => $event->trip->status->value,
                ];

                $this->fcmService->sendToUser($event->offer->driver->user, $title, $body, $data);
            }
        } elseif ($event instanceof TripOfferRejected) {
            // Notify driver that their offer was rejected/withdrawn
            if ($event->offer->driver && $event->offer->driver->user && $event->offer->driver->user->fcm_token) {
                $reasonText = $event->reason ? " ({$event->reason})" : '';
                $title = $locale === 'ar' ? 'تم رفض عرضك' : 'Your Offer Was Rejected';
                $body = $locale === 'ar'
                    ? "تم رفض عرضك على الرحلة من {$event->trip->pickup_address}{$reasonText}"
                    : "Your offer for the trip from {$event->trip->pickup_address} has been rejected{$reasonText}";

                $data = [
                    'type' => 'trip_offer_rejected',
                    'trip_id' => (string) $event->trip->id,
                    'offer_id' => (string) $event->offer->id,
                    'reason' => $event->reason,
                ];

                $this->fcmService->sendToUser($event->offer->driver->user, $title, $body, $data);
            }
        }
    }
}
