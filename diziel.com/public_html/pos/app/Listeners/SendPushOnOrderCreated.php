<?php

namespace App\Listeners;

use App\Events\OrderCreated;
use App\Services\PushNotificationService;
use Illuminate\Contracts\Queue\ShouldQueue;

class SendPushOnOrderCreated implements ShouldQueue
{
    public function __construct(private readonly PushNotificationService $push) {}

    public function handle(OrderCreated $event): void
    {
        $order = $event->order->loadMissing('user');

        $channelLabel = $order->channel === 'online' ? 'Online order' : 'New order';
        $title          = $channelLabel.' '.$order->reference;
        $body           = 'Tap to open orders · Total '.number_format((float) $order->total, 2);

        $userIds = $this->push->recipientUserIds($order->vendor_id, $order->user_id);

        $this->push->sendToVendorUserIds($order->vendor_id, $userIds, $title, $body, [
            'type'      => 'order_created',
            'order_id'  => $order->id,
            'reference' => $order->reference,
            'channel'   => $order->channel ?? 'pos',
        ]);
    }
}
