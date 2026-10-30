<?php

namespace App\Services;

use App\Exceptions\TransferStateException;
use App\Models\StockMovement;
use App\Models\StockTransfer;
use App\Support\InventoryCache;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class StockTransferService
{
    public function __construct(
        private readonly InventoryBalanceService $balances,
        private readonly InventoryCache $inventoryCache,
        private readonly FifoCostingService $fifoCosting
    ) {}

    public function list(array $filters, User $user): LengthAwarePaginator
    {
        return StockTransfer::with([
            'fromBranch:id,name',
            'toBranch:id,name',
            'fromWarehouse:id,name,code',
            'toWarehouse:id,name,code',
            'creator:id,name',
            'postedBy:id,name',
            'receivedBy:id,name',
        ])
            ->where('vendor_id', $user->vendor_id)
            ->when($filters['from_branch_id'] ?? null, fn ($q, $v) => $q->where('from_branch_id', $v))
            ->when($filters['to_branch_id'] ?? null, fn ($q, $v) => $q->where('to_branch_id', $v))
            ->when($filters['from_warehouse_id'] ?? null, fn ($q, $v) => $q->where('from_warehouse_id', $v))
            ->when($filters['to_warehouse_id'] ?? null, fn ($q, $v) => $q->where('to_warehouse_id', $v))
            ->when($filters['status'] ?? null, fn ($q, $v) => $q->where('status', $v))
            ->when($filters['search'] ?? null, fn ($q, $s) => $q->where('reference', 'like', "%{$s}%"))
            ->orderByDesc('created_at')
            ->paginate($filters['per_page'] ?? 20);
    }

    public function create(array $data, User $user): StockTransfer
    {
        $this->ensureDistinctWarehouses($data['from_warehouse_id'], $data['to_warehouse_id']);

        return DB::transaction(function () use ($data, $user) {
            $items = $data['items'];
            unset($data['items']);

            $transfer = StockTransfer::create(array_merge($data, [
                'vendor_id' => $user->vendor_id,
                'created_by' => $user->id,
                'status' => 'draft',
            ]));

            foreach ($items as $item) {
                $transfer->items()->create([
                    'product_id' => $item['product_id'],
                    'qty' => $item['qty'],
                    'unit_cost' => $item['unit_cost'],
                ]);
            }

            return $transfer->load($this->detailRelations());
        });
    }

    public function approve(StockTransfer $transfer): StockTransfer
    {
        if ($transfer->status !== 'draft') {
            throw ValidationException::withMessages(['status' => ['Only draft transfers can be approved.']]);
        }

        $transfer->update([
            'status' => 'approved',
            'approved_at' => now(),
        ]);

        return $transfer->fresh($this->detailRelations());
    }

    public function post(StockTransfer $transfer, User $user): StockTransfer
    {
        return DB::transaction(function () use ($transfer, $user) {
            $lockedTransfer = StockTransfer::whereKey($transfer->id)->lockForUpdate()->firstOrFail();

            if ($lockedTransfer->status !== 'approved') {
                throw new TransferStateException('Only approved transfers can be posted.', 'transfer_post_invalid_state');
            }

            if ($lockedTransfer->items()->count() === 0) {
                throw ValidationException::withMessages(['items' => ['Transfer has no items.']]);
            }

            $lockedTransfer->load(['items.product', 'fromWarehouse', 'toWarehouse']);
            $this->ensureDistinctWarehouses($lockedTransfer->from_warehouse_id, $lockedTransfer->to_warehouse_id);
            $this->assertWarehousesBelongToTransferContext($lockedTransfer);
            $this->assertEnoughStock($lockedTransfer);

            foreach ($lockedTransfer->items as $item) {
                if (! $item->product || ! $item->product->track_stock) {
                    continue;
                }

                $fifoCost = $this->fifoCosting->consumeOutbound(
                    $lockedTransfer->vendor_id,
                    $lockedTransfer->from_warehouse_id,
                    $item->product_id,
                    (float) $item->qty
                );
                $movementCost = $fifoCost['unit_cost'];
                $item->update(['unit_cost' => round($movementCost, 4)]);

                ['before' => $before, 'after' => $after] = $this->balances->apply(
                    $lockedTransfer->vendor_id,
                    $lockedTransfer->from_branch_id,
                    $lockedTransfer->from_warehouse_id,
                    $item->product_id,
                    -(float) $item->qty
                );

                $movement = StockMovement::create([
                    'vendor_id' => $lockedTransfer->vendor_id,
                    'branch_id' => $lockedTransfer->from_branch_id,
                    'warehouse_id' => $lockedTransfer->from_warehouse_id,
                    'product_id' => $item->product_id,
                    'user_id' => $user->id,
                    'type' => 'transfer_out',
                    'quantity' => -(float) $item->qty,
                    'quantity_before' => $before,
                    'quantity_after' => $after,
                    'unit_cost' => $movementCost,
                    'total_cost' => round((float) $item->qty * $movementCost, 4),
                    'avg_cost_after' => $this->balances->averageCost($lockedTransfer->from_warehouse_id, $item->product_id),
                    'reference_type' => StockTransfer::class,
                    'reference_id' => $lockedTransfer->id,
                    'note' => "TR#{$lockedTransfer->reference} OUT @avg_cost={$movementCost}",
                ]);

                $this->fifoCosting->recordConsumptionBatches(
                    $lockedTransfer->vendor_id,
                    $lockedTransfer->from_warehouse_id,
                    $item->product_id,
                    $fifoCost['batches'] ?? [],
                    null,
                    null,
                    $movement->id
                );
            }

            $lockedTransfer->update([
                'status' => 'in_transit',
                'posted_at' => now(),
                'posted_by' => $user->id,
            ]);

            $this->inventoryCache->invalidateWarehouse($lockedTransfer->vendor_id, $lockedTransfer->from_warehouse_id);
            $this->inventoryCache->invalidateMovements($lockedTransfer->vendor_id);

            Log::info('Stock transfer posted.', [
                'transfer_id' => $lockedTransfer->id,
                'reference' => $lockedTransfer->reference,
                'vendor_id' => $lockedTransfer->vendor_id,
                'posted_by' => $user->id,
            ]);

            return $lockedTransfer->fresh($this->detailRelations());
        });
    }

    public function receive(StockTransfer $transfer, User $user): StockTransfer
    {
        return DB::transaction(function () use ($transfer, $user) {
            $lockedTransfer = StockTransfer::whereKey($transfer->id)->lockForUpdate()->firstOrFail();

            if ($lockedTransfer->status !== 'in_transit') {
                throw new TransferStateException('Only in-transit transfers can be received.', 'transfer_receive_invalid_state');
            }

            $lockedTransfer->load(['items.product', 'fromWarehouse', 'toWarehouse']);
            $this->ensureDistinctWarehouses($lockedTransfer->from_warehouse_id, $lockedTransfer->to_warehouse_id);
            $this->assertWarehousesBelongToTransferContext($lockedTransfer);

            foreach ($lockedTransfer->items as $item) {
                if (! $item->product || ! $item->product->track_stock) {
                    continue;
                }

                $movementCost = (float) $item->unit_cost;

                ['before' => $before, 'after' => $after] = $this->balances->applyTransferIn(
                    $lockedTransfer->vendor_id,
                    $lockedTransfer->to_branch_id,
                    $lockedTransfer->to_warehouse_id,
                    $item->product_id,
                    (float) $item->qty,
                    $movementCost
                );

                $movement = StockMovement::create([
                    'vendor_id' => $lockedTransfer->vendor_id,
                    'branch_id' => $lockedTransfer->to_branch_id,
                    'warehouse_id' => $lockedTransfer->to_warehouse_id,
                    'product_id' => $item->product_id,
                    'user_id' => $user->id,
                    'type' => 'transfer_in',
                    'quantity' => (float) $item->qty,
                    'quantity_before' => $before,
                    'quantity_after' => $after,
                    'unit_cost' => $movementCost,
                    'total_cost' => round((float) $item->qty * $movementCost, 4),
                    'avg_cost_after' => $this->balances->averageCost($lockedTransfer->to_warehouse_id, $item->product_id),
                    'reference_type' => StockTransfer::class,
                    'reference_id' => $lockedTransfer->id,
                    'note' => "TR#{$lockedTransfer->reference} IN @avg_cost={$movementCost}",
                ]);

                $sourceConsumptions = StockMovement::query()
                    ->where('reference_type', StockTransfer::class)
                    ->where('reference_id', $lockedTransfer->id)
                    ->where('type', 'transfer_out')
                    ->where('product_id', $item->product_id)
                    ->orderBy('created_at')
                    ->pluck('id');

                $batches = \App\Models\InventoryCostLayerConsumption::query()
                    ->whereIn('stock_movement_id', $sourceConsumptions)
                    ->where('product_id', $item->product_id)
                    ->orderBy('created_at')
                    ->get();

                if ($batches->isEmpty()) {
                    $this->fifoCosting->addLayer(
                        $lockedTransfer->vendor_id,
                        $lockedTransfer->to_branch_id,
                        $lockedTransfer->to_warehouse_id,
                        $item->product_id,
                        (float) $item->qty,
                        $movementCost,
                        StockTransfer::class,
                        $lockedTransfer->id
                    );
                } else {
                    foreach ($batches as $batch) {
                        $this->fifoCosting->addLayer(
                            $lockedTransfer->vendor_id,
                            $lockedTransfer->to_branch_id,
                            $lockedTransfer->to_warehouse_id,
                            $item->product_id,
                            (float) $batch->consumed_qty,
                            (float) $batch->unit_cost,
                            StockTransfer::class,
                            $lockedTransfer->id
                        );
                    }
                }
            }

            $lockedTransfer->update([
                'status' => 'received',
                'received_at' => now(),
                'received_by' => $user->id,
            ]);

            $this->inventoryCache->invalidateWarehouse($lockedTransfer->vendor_id, $lockedTransfer->to_warehouse_id);
            $this->inventoryCache->invalidateMovements($lockedTransfer->vendor_id);

            Log::info('Stock transfer received.', [
                'transfer_id' => $lockedTransfer->id,
                'reference' => $lockedTransfer->reference,
                'vendor_id' => $lockedTransfer->vendor_id,
                'received_by' => $user->id,
            ]);

            return $lockedTransfer->fresh($this->detailRelations());
        });
    }

    private function ensureDistinctWarehouses(string $fromWarehouseId, string $toWarehouseId): void
    {
        if ($fromWarehouseId === $toWarehouseId) {
            throw ValidationException::withMessages([
                'to_warehouse_id' => ['Destination warehouse must be different from source warehouse.'],
            ]);
        }
    }

    private function assertEnoughStock(StockTransfer $transfer): void
    {
        $qtyByProduct = $transfer->items
            ->filter(fn ($i) => $i->product && $i->product->track_stock)
            ->groupBy('product_id')
            ->map(fn ($rows) => (float) $rows->sum(fn ($r) => (float) $r->qty));

        foreach ($qtyByProduct as $productId => $requiredQty) {
            $onHand = $this->balances->onHand($transfer->from_warehouse_id, $productId);
            if ($requiredQty > $onHand) {
                $product = $transfer->items->firstWhere('product_id', $productId)?->product;

                throw ValidationException::withMessages([
                    'items' => [
                        "Insufficient stock for [{$product?->name}]. Requested: {$requiredQty}, available: {$onHand}.",
                    ],
                ]);
            }
        }
    }

    private function detailRelations(): array
    {
        return [
            'items.product:id,name,sku,unit',
            'fromBranch:id,name',
            'toBranch:id,name',
            'fromWarehouse:id,name,code',
            'toWarehouse:id,name,code',
            'creator:id,name',
            'postedBy:id,name',
            'receivedBy:id,name',
        ];
    }

    private function assertWarehousesBelongToTransferContext(StockTransfer $transfer): void
    {
        $fromWarehouse = $transfer->fromWarehouse;
        $toWarehouse = $transfer->toWarehouse;

        if (! $fromWarehouse || ! $toWarehouse) {
            throw ValidationException::withMessages([
                'warehouse_id' => ['Both source and destination warehouses are required.'],
            ]);
        }

        if ($fromWarehouse->vendor_id !== $transfer->vendor_id || $toWarehouse->vendor_id !== $transfer->vendor_id) {
            throw ValidationException::withMessages([
                'warehouse_id' => ['Warehouses must belong to the same vendor as the transfer.'],
            ]);
        }

        if ($fromWarehouse->branch_id !== $transfer->from_branch_id) {
            throw ValidationException::withMessages([
                'from_warehouse_id' => ['Source warehouse does not belong to the selected source branch.'],
            ]);
        }

        if ($toWarehouse->branch_id !== $transfer->to_branch_id) {
            throw ValidationException::withMessages([
                'to_warehouse_id' => ['Destination warehouse does not belong to the selected destination branch.'],
            ]);
        }
    }
}
