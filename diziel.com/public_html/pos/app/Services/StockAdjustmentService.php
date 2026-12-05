<?php

namespace App\Services;

use App\Events\LowStockDetected;
use App\Models\StockAdjustment;
use App\Models\StockMovement;
use App\Support\InventoryCache;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class StockAdjustmentService
{
    private const OUTBOUND = ['adjustment_out', 'damaged'];

    public function __construct(
        private readonly InventoryBalanceService $balances,
        private readonly InventoryCache $inventoryCache
    ) {}

    public function list(array $filters, User $user): LengthAwarePaginator
    {
        return StockAdjustment::with(['branch:id,name', 'warehouse:id,name,code', 'user:id,name', 'approvedBy:id,name'])
            ->where('vendor_id', $user->vendor_id)
            ->when($filters['branch_id'] ?? null, fn ($q, $v) => $q->where('branch_id', $v))
            ->when($filters['warehouse_id'] ?? null, fn ($q, $v) => $q->where('warehouse_id', $v))
            ->when($filters['status'] ?? null, fn ($q, $v) => $q->where('status', $v))
            ->when($filters['adjustment_type'] ?? null, fn ($q, $v) => $q->where('adjustment_type', $v))
            ->when($filters['date_from'] ?? null, fn ($q, $v) => $q->whereDate('date', '>=', $v))
            ->when($filters['date_to'] ?? null, fn ($q, $v) => $q->whereDate('date', '<=', $v))
            ->orderByDesc('date')
            ->orderByDesc('created_at')
            ->paginate($filters['per_page'] ?? 20);
    }

    public function create(array $data, User $user): StockAdjustment
    {
        return DB::transaction(function () use ($data, $user) {
            $items = $data['items'];
            unset($data['items']);

            $adjustment = StockAdjustment::create(array_merge($data, [
                'vendor_id' => $user->vendor_id,
                'user_id'   => $user->id,
                'status'    => 'draft',
            ]));

            foreach ($items as $item) {
                $adjustment->items()->create([
                    'product_id' => $item['product_id'],
                    'qty'        => $item['qty'],
                    'note'       => $item['note'] ?? null,
                ]);
            }

            return $adjustment->load(['items.product:id,name,sku', 'branch:id,name', 'warehouse:id,name,code']);
        });
    }

    public function update(StockAdjustment $adjustment, array $data, User $user): StockAdjustment
    {
        if ($adjustment->status !== 'draft') {
            throw ValidationException::withMessages(['status' => ['Only draft adjustments can be edited.']]);
        }

        return DB::transaction(function () use ($adjustment, $data, $user) {
            $items = $data['items'] ?? null;
            unset($data['items']);

            if ($items !== null) {
                $adjustment->items()->delete();
                foreach ($items as $item) {
                    $adjustment->items()->create([
                        'product_id' => $item['product_id'],
                        'qty'        => $item['qty'],
                        'note'       => $item['note'] ?? null,
                    ]);
                }
            }

            $adjustment->update($data);
            return $adjustment->load(['items.product:id,name,sku', 'branch:id,name', 'warehouse:id,name,code']);
        });
    }

    public function approve(StockAdjustment $adjustment, User $user): StockAdjustment
    {
        if ($adjustment->status !== 'draft') {
            throw ValidationException::withMessages(['status' => ['Only draft adjustments can be approved.']]);
        }

        $adjustment->update([
            'status'      => 'approved',
            'approved_by' => $user->id,
            'approved_at' => now(),
        ]);

        return $adjustment->fresh();
    }

    public function post(StockAdjustment $adjustment, User $user): StockAdjustment
    {
        if (! in_array($adjustment->status, ['draft', 'approved'])) {
            throw ValidationException::withMessages(['status' => ['Only draft or approved adjustments can be posted.']]);
        }

        if ($adjustment->items()->count() === 0) {
            throw ValidationException::withMessages(['items' => ['Adjustment has no items.']]);
        }

        if (! $adjustment->warehouse_id) {
            throw ValidationException::withMessages(['warehouse_id' => ['Adjustment must be assigned to a warehouse before posting.']]);
        }

        return DB::transaction(function () use ($adjustment, $user) {
            $adjustment->load('items.product');
            $isOutbound = in_array($adjustment->adjustment_type, self::OUTBOUND);

            foreach ($adjustment->items as $item) {
                if (! $item->product || ! $item->product->track_stock) {
                    continue;
                }

                $currentQty = $this->balances->onHand($adjustment->warehouse_id, $item->product_id);

                if ($adjustment->adjustment_type === 'stock_count') {
                    $delta = (float) $item->qty - $currentQty;
                } elseif ($isOutbound) {
                    $delta = -(float) $item->qty;
                } else {
                    $delta = (float) $item->qty;
                }

                if ($currentQty + $delta < 0 && $adjustment->adjustment_type !== 'damaged') {
                    throw ValidationException::withMessages([
                        'items' => [
                            "Product [{$item->product->name}] would reach negative stock. Current: {$currentQty}.",
                        ],
                    ]);
                }

                ['before' => $before, 'after' => $after] = $this->balances->apply(
                    $adjustment->vendor_id,
                    $adjustment->branch_id,
                    $adjustment->warehouse_id,
                    $item->product_id,
                    $delta
                );

                $movementUnitCost = $this->balances->averageCost($adjustment->warehouse_id, $item->product_id);

                StockMovement::create([
                    'vendor_id'       => $adjustment->vendor_id,
                    'branch_id'       => $adjustment->branch_id,
                    'warehouse_id'    => $adjustment->warehouse_id,
                    'product_id'      => $item->product_id,
                    'user_id'         => $user->id,
                    'type'            => $adjustment->adjustment_type,
                    'quantity'        => $delta,
                    'quantity_before' => $before,
                    'quantity_after'  => $after,
                    'unit_cost'       => $movementUnitCost,
                    'total_cost'      => round(abs($delta) * $movementUnitCost, 4),
                    'avg_cost_after'  => $this->balances->averageCost($adjustment->warehouse_id, $item->product_id),
                    'reference_type'  => StockAdjustment::class,
                    'reference_id'    => $adjustment->id,
                    'note'            => $item->note ?? "ADJ#{$adjustment->reference}",
                ]);

                $item->update(['quantity_before' => $before, 'quantity_after' => $after]);

                if ($delta < 0 && $item->product->low_stock_threshold !== null && $after <= $item->product->low_stock_threshold) {
                    LowStockDetected::dispatch($item->product, $adjustment->branch_id, $after);
                }
            }

            $adjustment->update([
                'status'    => 'posted',
                'posted_at' => now(),
                ...(! $adjustment->approved_by ? ['approved_by' => $user->id, 'approved_at' => now()] : []),
            ]);

            $this->inventoryCache->invalidateWarehouse($adjustment->vendor_id, $adjustment->warehouse_id);
            $this->inventoryCache->invalidateMovements($adjustment->vendor_id);

            return $adjustment->fresh(['items.product:id,name,sku', 'branch:id,name', 'warehouse:id,name,code', 'approvedBy:id,name']);
        });
    }

    public function cancel(StockAdjustment $adjustment): StockAdjustment
    {
        if ($adjustment->status === 'posted') {
            throw ValidationException::withMessages(['status' => ['Posted adjustments cannot be cancelled.']]);
        }

        $adjustment->update(['status' => 'cancelled']);
        return $adjustment;
    }

    public function delete(StockAdjustment $adjustment): void
    {
        if ($adjustment->status === 'posted') {
            throw ValidationException::withMessages(['status' => ['Posted adjustments cannot be deleted.']]);
        }

        $adjustment->delete();
    }
}
