<?php

namespace App\Notifications\Trip;

use App\Models\Trip;
use App\Models\TripOffer;
use App\Services\Notification\FcmService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\App;

class TripOfferCreatedNotification extends Notification implements ShouldQueue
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

        // Notify trip owner about new offer
        $title = $locale === 'ar'
            ? 'عرض جديد على رحلتك'
            : 'New Offer on Your Trip';

        $driverName = $this->offer->driver->user->name ?? 'Driver';
        $price = number_format($this->offer->offered_price, 2);
        $body = $locale === 'ar'
            ? "عرض جديد من السائق {$driverName} بسعر {$price}"
            : "New offer from driver {$driverName} for {$price}";

        $data = [
            'type' => 'trip_offer_created',
            'trip_id' => (string) $this->trip->id,
            'offer_id' => (string) $this->offer->id,
            'driver_id' => (string) $this->offer->driver_id,
            'offered_price' => (string) $this->offer->offered_price,
        ];

        $fcmService = app(FcmService::class);
        $fcmService->sendToUser($notifiable, $title, $body, $data);
    }
}
