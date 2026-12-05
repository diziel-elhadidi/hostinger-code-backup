<?php

namespace App\Notifications;

use App\Models\Refund;
use Illuminate\Notifications\Notification;

class RefundCompletedNotification extends Notification
{
    public function __construct(private readonly Refund $refund) {}

    public function via(): array
    {
        return ['database'];
    }

    public function toDatabase(): array
    {
        return [
            'type'      => 'refund_completed',
            'refund_id' => $this->refund->id,
            'order_id'  => $this->refund->order_id,
            'total'     => $this->refund->total,
            'reason'    => $this->refund->reason,
            'cashier'   => $this->refund->user->name ?? null,
        ];
    }
}
