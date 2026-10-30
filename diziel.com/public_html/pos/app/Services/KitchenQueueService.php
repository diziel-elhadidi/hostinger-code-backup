<?php

namespace App\Services;

use App\Models\Order;
use App\Support\OrderFulfillmentStatus;
use Illuminate\Support\Facades\Cache;

class KitchenQueueService
{
    private const CACHE_TTL = 30; // seconds

    /**
     * Returns how many 'preparing' orders are ahead of the given order at the same branch.
     * 0 = currently being prepared (or next up).
     */
    public function getPosition(Order $order): int
    {
        if ($order->fulfillment_status !== OrderFulfillmentStatus::PREPARING) {
            return 0;
        }

        $cacheKey = "kitchen_pos:{$order->vendor_id}:{$order->branch_id}:{$order->id}";

        return Cache::remember($cacheKey, self::CACHE_TTL, function () use ($order) {
            // ULIDs are lexicographically sortable by creation time
            return Order::where('vendor_id', $order->vendor_id)
                ->where('branch_id', $order->branch_id)
                ->where('fulfillment_status', OrderFulfillmentStatus::PREPARING)
                ->where('id', '<', $order->id)
                ->count();
        });
    }

    public function getLabel(int $position): string
    {
        return match (true) {
            $position === 0 => 'Your order is being prepared now',
            $position === 1 => '1 order ahead of you',
            default         => "{$position} orders ahead of you",
        };
    }

    /** Bust queue cache for a branch when any order changes status */
    public function bustBranchCache(string $vendorId, string $branchId): void
    {
        Cache::forget("kitchen_load:{$vendorId}:{$branchId}");
    }
}
