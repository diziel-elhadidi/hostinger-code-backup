<?php

namespace App\Notifications;

use Illuminate\Notifications\Notification;

class SubscriptionExpiredNotification extends Notification
{
    public function __construct(private readonly string $planName) {}

    public function via(): array
    {
        return ['database'];
    }

    public function toDatabase(): array
    {
        return [
            'type'      => 'subscription_expired',
            'plan_name' => $this->planName,
        ];
    }
}
