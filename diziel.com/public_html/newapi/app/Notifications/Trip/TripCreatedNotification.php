<?php

namespace App\Notifications\Trip;

use App\Models\Trip;
use App\Services\Notification\FcmService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\App;

class TripCreatedNotification extends Notification implements ShouldQueue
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

        // For drivers: notify about new trip
        if ($notifiable->isDriver()) {
            $title = $locale === 'ar'
                ? 'رحلة جديدة متاحة'
                : 'New Trip Available';

            $body = $locale === 'ar'
                ? "رحلة جديدة من {$this->trip->pickup_address} إلى {$this->trip->destination_address}"
                : "New trip from {$this->trip->pickup_address} to {$this->trip->destination_address}";
        } else {
            // For users: confirm trip creation
            $title = $locale === 'ar'
                ? 'تم إنشاء الرحلة بنجاح'
                : 'Trip Created Successfully';

            $body = $locale === 'ar'
                ? "تم إنشاء رحلتك من {$this->trip->pickup_address} إلى {$this->trip->destination_address}"
                : "Your trip from {$this->trip->pickup_address} to {$this->trip->destination_address} has been created";
        }

        $data = [
            'type' => 'trip_created',
            'trip_id' => (string) $this->trip->id,
            'status' => $this->trip->status->value,
            'pickup_address' => $this->trip->pickup_address,
            'destination_address' => $this->trip->destination_address,
        ];

        $fcmService = app(FcmService::class);
        $fcmService->sendToUser($notifiable, $title, $body, $data);
    }
}
