<?php

namespace App\Notifications\Trip;

use App\Models\Trip;
use App\Services\Notification\FcmService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\App;

class TripCancelledNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public Trip $trip,
        public ?string $reason = null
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

        // Notify user/driver that trip was cancelled
        $title = $locale === 'ar'
            ? 'تم إلغاء الرحلة'
            : 'Trip Cancelled';

        $reasonText = $this->reason ? " ({$this->reason})" : '';
        $body = $locale === 'ar'
            ? "تم إلغاء رحلتك من {$this->trip->pickup_address}{$reasonText}"
            : "Your trip from {$this->trip->pickup_address} has been cancelled{$reasonText}";

        $data = [
            'type' => 'trip_cancelled',
            'trip_id' => (string) $this->trip->id,
            'status' => $this->trip->status->value,
            'reason' => $this->reason,
        ];

        $fcmService = app(FcmService::class);
        $fcmService->sendToUser($notifiable, $title, $body, $data);
    }
}
