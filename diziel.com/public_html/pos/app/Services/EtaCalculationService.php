<?php

namespace App\Services;

use App\Models\Order;
use App\Support\OrderFulfillmentStatus;
use Carbon\Carbon;

class EtaCalculationService
{
    private const SYSTEM_DEFAULT_MINUTES = 20;
    private const LOAD_PENALTY_PER_ORDER = 2;  // minutes per active order ahead
    private const ITEM_PENALTY_THRESHOLD = 3;  // items above this add time
    private const ITEM_PENALTY_MINUTES   = 1;  // per extra item

    /**
     * Calculate estimated ready time for a new order.
     * Returns null when ETA cannot be meaningfully computed (e.g., terminal states).
     */
    public function calculate(Order $order): ?Carbon
    {
        // Terminal states don't need ETA
        $status = $order->fulfillment_status ?? OrderFulfillmentStatus::PREPARING;
        if (in_array($status, [OrderFulfillmentStatus::COMPLETED, OrderFulfillmentStatus::CANCELLED], true)) {
            return null;
        }

        $order->loadMissing(['vendor', 'branch', 'items']);

        $baseMins = $this->resolveBasePrepMinutes($order);
        $load     = $this->countActiveKitchenLoad($order);
        $items    = $order->items->count();

        $totalMins = $baseMins
            + ($load * self::LOAD_PENALTY_PER_ORDER)
            + (max(0, $items - self::ITEM_PENALTY_THRESHOLD) * self::ITEM_PENALTY_MINUTES);

        return now()->addMinutes(max(1, $totalMins));
    }

    private function resolveBasePrepMinutes(Order $order): int
    {
        if (! is_null($order->branch?->avg_prep_minutes)) {
            return (int) $order->branch->avg_prep_minutes;
        }

        if (! is_null($order->vendor?->avg_prep_minutes)) {
            return (int) $order->vendor->avg_prep_minutes;
        }

        return self::SYSTEM_DEFAULT_MINUTES;
    }

    private function countActiveKitchenLoad(Order $order): int
    {
        // Count orders being prepared at the same branch (excluding current order)
        return Order::where('vendor_id', $order->vendor_id)
            ->where('branch_id', $order->branch_id)
            ->where('fulfillment_status', OrderFulfillmentStatus::PREPARING)
            ->where('id', '!=', $order->id)
            ->count();
    }
}
