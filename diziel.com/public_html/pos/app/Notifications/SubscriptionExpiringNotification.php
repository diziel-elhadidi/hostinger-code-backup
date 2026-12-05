<?php

namespace App\Notifications;

use Illuminate\Notifications\Notification;

class SubscriptionExpiringNotification extends Notification
{
    public function __construct(
        private readonly string $planName,
        private readonly string $expiresAt,
        private readonly int    $daysLeft,
    ) {}

    public function via(): array
    {
        return ['database'];
    }

    public function toDatabase(): array
    {
        return [
            'type'       => 'subscription_expiring',
            'plan_name'  => $this->planName,
            'expires_at' => $this->expiresAt,
            'days_left'  => $this->daysLeft,
        ];
    }
}
