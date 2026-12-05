<?php

namespace App\Notifications;

use App\Models\Order;
use Illuminate\Notifications\Notification;

class NewOrderNotification extends Notification
{
    public function __construct(private readonly Order $order) {}

    public function via(): array
    {
        return ['database'];
    }

    public function toDatabase(): array
    {
        return [
            'type'      => 'new_order',
            'order_id'  => $this->order->id,
            'reference' => $this->order->reference,
            'total'     => $this->order->total,
            'branch_id' => $this->order->branch_id,
            'cashier'   => $this->order->user->name ?? null,
        ];
    }
}
