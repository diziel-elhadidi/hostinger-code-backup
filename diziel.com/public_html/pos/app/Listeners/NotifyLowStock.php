<?php

namespace App\Listeners;

use App\Events\LowStockDetected;
use App\Services\NotificationService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Support\Facades\Cache;

class NotifyLowStock implements ShouldQueue
{
    public function __construct(private readonly NotificationService $notifications) {}

    public function handle(LowStockDetected $event): void
    {
        if ($this->alreadyNotified($event->product->id, $event->branchId)) {
            return;
        }

        $p = $event->product;

        $this->notifications->notifyVendor($p->vendor_id, 'low_stock', [
            'title'   => 'Low stock: '.$p->name,
            'message' => 'Only '.$event->currentStock.' units left (threshold: '.$p->low_stock_threshold.').',
            'data'    => [
                'product_id'          => $p->id,
                'product_name'        => $p->name,
                'sku'                 => $p->sku,
                'branch_id'           => $event->branchId,
                'current_stock'       => $event->currentStock,
                'low_stock_threshold' => $p->low_stock_threshold,
            ],
        ]);

        $this->markNotified($event->product->id, $event->branchId);
    }

    private function alreadyNotified(string $productId, string $branchId): bool
    {
        return Cache::has($this->cacheKey($productId, $branchId));
    }

    private function markNotified(string $productId, string $branchId): void
    {
        Cache::put($this->cacheKey($productId, $branchId), true, now()->addHour());
    }

    private function cacheKey(string $productId, string $branchId): string
    {
        return "low_stock_notified:{$productId}:{$branchId}";
    }
}
