<?php

namespace App\Observers;

use App\Models\Order;
use App\Services\EtaCalculationService;
use App\Services\KitchenQueueService;
use App\Services\OrderSequenceService;
use App\Services\OrderTrackingEventLogger;
use App\Support\OrderPublicStatus;

class OrderObserver
{
    public function __construct(
        private readonly OrderTrackingEventLogger $logger,
        private readonly EtaCalculationService    $eta,
        private readonly KitchenQueueService      $queue,
        private readonly OrderSequenceService     $sequence,
    ) {}

    /** Fires after a new Order is persisted (inside the creating transaction). */
    public function created(Order $order): void
    {
        $seqNumber = $this->sequence->nextFor($order->vendor_id);

        $updates = [
            'sequence_number'     => $seqNumber,
            'order_public_status' => OrderPublicStatus::fromFulfillment($order->fulfillment_status),
            'estimated_ready_at'  => $this->eta->calculate($order),
        ];

        // Replace the auto-generated random reference (ORD-260508-VSAE / WEB-260508-…)
        // with a human-friendly per-vendor sequence: ORD-000001, ORD-000002, …
        // Custom/manually-set references are left untouched (tests, imports, etc.).
        if (preg_match('/^(ORD|WEB)-\d{6}-[A-Z0-9]{4}$/', (string) $order->reference, $m)) {
            $updates['reference'] = $m[1] . '-' . str_pad((string) $seqNumber, 6, '0', STR_PAD_LEFT);
        }

        Order::withoutEvents(function () use ($order, $updates) {
            $order->update($updates);
        });

        if (isset($updates['reference'])) {
            $order->reference = $updates['reference'];
        }
        $order->sequence_number = $seqNumber;

        // Write the first tracking event
        $this->logger->logCreated($order);
    }

    /** Fires after any Order attribute is updated. */
    public function updated(Order $order): void
    {
        if (! $order->wasChanged('fulfillment_status')) {
            return;
        }

        $newStatus = $order->fulfillment_status;

        // Bust queue cache so the next position query is fresh
        $this->queue->bustBranchCache($order->vendor_id, $order->branch_id);

        // Sync public status
        Order::withoutEvents(function () use ($order, $newStatus) {
            $order->update([
                'order_public_status' => OrderPublicStatus::fromFulfillment($newStatus),
            ]);
        });

        // Append to the real event timeline
        $this->logger->logStatusChange($order);
    }
}
