<?php

namespace App\Notifications\Trip;

use App\Models\Trip;
use App\Models\TripOffer;
use App\Services\Notification\FcmService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\App;

class TripAcceptedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public Trip $trip,
        public TripOffer $offer
    ) {}

    /**
     * Get the notification's delivery channels.
     *
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['fcm'];
    }

    /**
     * Send FCM notification.
     */
    public function toFcm(object $notifiable): void
    {
        $locale = App::getLocale();

        // Notify user that their trip was accepted
        $title = $locale === 'ar'
            ? 'تم قبول رحلتك'
            : 'Your Trip Was Accepted';

        $driverName = $this->offer->driver->user->name ?? 'Driver';
        $body = $locale === 'ar'
            ? "تم قبول رحلتك من قبل السائق {$driverName}"
            : "Your trip has been accepted by driver {$driverName}";

        $data = [
            'type' => 'trip_accepted',
            'trip_id' => (string) $this->trip->id,
            'offer_id' => (string) $this->offer->id,
            'status' => $this->trip->status->value,
            'driver_id' => (string) $this->offer->driver_id,
        ];

        $fcmService = app(FcmService::class);
        $fcmService->sendToUser($notifiable, $title, $body, $data);
    }
}
