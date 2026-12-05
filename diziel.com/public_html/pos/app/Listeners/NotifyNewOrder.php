<?php

namespace App\Listeners;

use App\Events\OrderCreated;
use App\Services\NotificationService;
use Illuminate\Contracts\Queue\ShouldQueue;

class NotifyNewOrder implements ShouldQueue
{
    public function __construct(private readonly NotificationService $notifications) {}

    public function handle(OrderCreated $event): void
    {
        $order = $event->order->loadMissing('user');

        $channelLabel = $order->channel === 'online' ? 'Online order' : 'New order';
        $cashier      = $order->user->name ?? null;

        $this->notifications->notifyVendor($order->vendor_id, 'order_created', [
            'title'             => $channelLabel.' '.$order->reference,
            'message'           => 'Total '.number_format((float) $order->total, 2).($cashier ? " · {$cashier}" : ''),
            'exclude_user_id'   => $order->user_id,
            'data'              => [
                'order_id'  => $order->id,
                'reference' => $order->reference,
                'total'     => $order->total,
                'channel'   => $order->channel ?? 'pos',
                'cashier'   => $cashier,
            ],
        ]);
    }
}
