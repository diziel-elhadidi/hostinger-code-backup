<?php

namespace App\Services;

use App\Exceptions\StockCountStateException;
use App\Models\StockCount;
use App\Models\StockMovement;
use App\Support\InventoryCache;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class StockCountService
{
    public function __construct(
        private readonly InventoryBalanceService $balances,
        private readonly InventoryCache $inventoryCache
    ) {}

    public function list(array $filters, User $user): LengthAwarePaginator
    {
        return StockCount::with(['branch:id,name', 'warehouse:id,name,code', 'creator:id,name', 'postedBy:id,name'])
            ->where('vendor_id', $user->vendor_id)
            ->when($filters['branch_id'] ?? null, fn ($q, $v) => $q->where('branch_id', $v))
            ->when($filters['warehouse_id'] ?? null, fn ($q, $v) => $q->where('warehouse_id', $v))
            ->when($filters['status'] ?? null, fn ($q, $v) => $q->where('status', $v))
            ->when($filters['search'] ?? null, fn ($q, $s) => $q->where('reference', 'like', "%{$s}%"))
            ->orderByDesc('created_at')
            ->paginate($filters['per_page'] ?? 20);
    }

    public function create(array $data, User $user): StockCount
    {
        return DB::transaction(function () use ($data, $user) {
            $items = $data['items'];
            unset($data['items']);

            $count = StockCount::create(array_merge($data, [
                'vendor_id' => $user->vendor_id,
                'created_by' => $user->id,
                'status' => 'draft',
            ]));

            foreach ($items as $item) {
                $systemQty = $this->balances->onHand($count->warehouse_id, $item['product_id']);
                $countedQty = (float) $item['counted_qty'];
                $variance = $countedQty - $systemQty;

                $count->items()->create([
                    'product_id' => $item['product_id'],
                    'system_qty' => $systemQty,
                    'counted_qty' => $countedQty,
                    'variance_qty' => $variance,
                ]);
            }

            return $count->load($this->detailRelations());
        });
    }

    public function post(StockCount $count, User $user): StockCount
    {
        return DB::transaction(function () use ($count, $user) {
            $lockedCount = StockCount::whereKey($count->id)->lockForUpdate()->firstOrFail();

            if ($lockedCount->status !== 'draft') {
                throw new StockCountStateException('Only draft counts can be posted.', 'stock_count_post_invalid_state');
            }

            $lockedCount->load('items.product');
            if ($lockedCount->items->count() === 0) {
                throw ValidationException::withMessages(['items' => ['Stock count has no items.']]);
            }

            foreach ($lockedCount->items as $item) {
                if (! $item->product || ! $item->product->track_stock) {
                    continue;
                }

                // Snapshot-safe posting: use stored system snapshot captured at create-time.
                $delta = (float) $item->counted_qty - (float) $item->system_qty;

                if (abs($delta) < 0.0001) {
                    continue;
                }

                $currentAvgCost = $this->balances->averageCost($lockedCount->warehouse_id, $item->product_id);
                $movementUnitCost = $delta > 0 ? $currentAvgCost : $currentAvgCost;

                ['before' => $before, 'after' => $after] = $this->balances->apply(
                    $lockedCount->vendor_id,
                    $lockedCount->branch_id,
                    $lockedCount->warehouse_id,
                    $item->product_id,
                    $delta,
                    $delta > 0 ? $currentAvgCost : 0.0
                );

                StockMovement::create([
                    'vendor_id' => $lockedCount->vendor_id,
                    'branch_id' => $lockedCount->branch_id,
                    'warehouse_id' => $lockedCount->warehouse_id,
                    'product_id' => $item->product_id,
                    'user_id' => $user->id,
                    'type' => $delta > 0 ? 'stock_count_gain' : 'stock_count_loss',
                    'quantity' => $delta,
                    'quantity_before' => $before,
                    'quantity_after' => $after,
                    'unit_cost' => $movementUnitCost,
                    'total_cost' => round(abs($delta) * $movementUnitCost, 4),
                    'avg_cost_after' => $this->balances->averageCost($lockedCount->warehouse_id, $item->product_id),
                    'reference_type' => StockCount::class,
                    'reference_id' => $lockedCount->id,
                    'note' => "SC#{$lockedCount->reference}",
                ]);
            }

            $lockedCount->update([
                'status' => 'posted',
                'posted_at' => now(),
                'posted_by' => $user->id,
            ]);

            $this->inventoryCache->invalidateWarehouse($lockedCount->vendor_id, $lockedCount->warehouse_id);
            $this->inventoryCache->invalidateMovements($lockedCount->vendor_id);

            return $lockedCount->fresh($this->detailRelations());
        });
    }

    private function detailRelations(): array
    {
        return [
            'items.product:id,name,sku,unit,cost',
            'branch:id,name',
            'warehouse:id,name,code',
            'creator:id,name',
            'postedBy:id,name',
        ];
    }
}
