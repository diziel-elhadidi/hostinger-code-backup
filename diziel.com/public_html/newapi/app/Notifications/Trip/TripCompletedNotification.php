<?php

namespace App\Notifications\Trip;

use App\Models\Trip;
use App\Services\Notification\FcmService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\App;

class TripCompletedNotification extends Notification implements ShouldQueue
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

        // Notify user that trip is completed
        $title = $locale === 'ar'
            ? 'تم إكمال الرحلة'
            : 'Trip Completed';

        $body = $locale === 'ar'
            ? 'تم إكمال رحلتك بنجاح. يمكنك تقييم السائق الآن'
            : 'Your trip has been completed successfully. You can now rate the driver';

        $data = [
            'type' => 'trip_completed',
            'trip_id' => (string) $this->trip->id,
            'status' => $this->trip->status->value,
            'destination_address' => $this->trip->destination_address,
        ];

        $fcmService = app(FcmService::class);
        $fcmService->sendToUser($notifiable, $title, $body, $data);
    }
}
