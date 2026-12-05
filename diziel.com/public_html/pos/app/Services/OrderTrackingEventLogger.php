<?php

namespace App\Services;

use App\Models\Order;
use App\Models\OrderTrackingEvent;
use App\Support\OrderFulfillmentStatus;

class OrderTrackingEventLogger
{
    private const STATUS_LABELS = [
        'received'  => 'Order Received',
        OrderFulfillmentStatus::PREPARING  => 'Kitchen Started Preparing',
        OrderFulfillmentStatus::READY      => 'Ready for Pickup',
        OrderFulfillmentStatus::COMPLETED  => 'Order Completed',
        OrderFulfillmentStatus::CANCELLED  => 'Order Cancelled',
    ];

    public function logCreated(Order $order): void
    {
        $this->log($order, 'received', self::STATUS_LABELS['received']);

        // Also log the initial fulfillment status if it skips 'received'
        // (e.g., vendor default is 'ready' for express orders)
        $fulfillment = $order->fulfillment_status;
        if ($fulfillment && $fulfillment !== OrderFulfillmentStatus::PREPARING) {
            $this->log($order, $fulfillment, self::STATUS_LABELS[$fulfillment] ?? ucfirst($fulfillment));
        }
    }

    public function logStatusChange(Order $order): void
    {
        $status = $order->fulfillment_status;
        if (! $status) {
            return;
        }

        $this->log($order, $status, self::STATUS_LABELS[$status] ?? ucfirst($status));
    }

    public function log(Order $order, string $status, string $label, ?string $message = null, ?array $metadata = null): void
    {
        OrderTrackingEvent::create([
            'vendor_id'    => $order->vendor_id,
            'order_id'     => $order->id,
            'status'       => $status,
            'public_label' => $label,
            'message'      => $message,
            'metadata'     => $metadata,
        ]);
    }
}
