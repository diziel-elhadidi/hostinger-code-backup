<?php

namespace App\Notifications\Trip;

use App\Models\Trip;
use App\Services\Notification\FcmService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\App;

class TripStartedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public Trip $trip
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

        // Notify user that trip has started
        $title = $locale === 'ar'
            ? 'تم بدء الرحلة'
            : 'Trip Started';

        $body = $locale === 'ar'
            ? "تم بدء رحلتك من {$this->trip->pickup_address}"
            : "Your trip from {$this->trip->pickup_address} has started";

        $data = [
            'type' => 'trip_started',
            'trip_id' => (string) $this->trip->id,
            'status' => $this->trip->status->value,
            'pickup_address' => $this->trip->pickup_address,
        ];

        $fcmService = app(FcmService::class);
        $fcmService->sendToUser($notifiable, $title, $body, $data);
    }
}
