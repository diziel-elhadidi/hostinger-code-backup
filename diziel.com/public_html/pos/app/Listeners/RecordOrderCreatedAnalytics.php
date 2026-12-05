<?php

namespace App\Listeners;

use App\Events\OrderCreated;
use App\Services\AnalyticsRollupService;
use App\Services\FirebaseService;
use Illuminate\Contracts\Queue\ShouldQueue;

class RecordOrderCreatedAnalytics implements ShouldQueue
{
    public function __construct(
        private readonly AnalyticsRollupService $rollup,
        private readonly FirebaseService $firebase,
    ) {}

    public function handle(OrderCreated $event): void
    {
        $order = $event->order;

        $this->rollup->recordOrderCreated($order);

        $this->firebase->logEvent('order_created', [
            'vendor_id' => $order->vendor_id,
            'order_id'  => $order->id,
            'value'     => (float) $order->total,
            'channel'   => $order->channel ?? 'pos',
        ]);
    }
}
