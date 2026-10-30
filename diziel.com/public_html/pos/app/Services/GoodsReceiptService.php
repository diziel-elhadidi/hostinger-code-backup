<?php

namespace App\Services;

use App\Events\LowStockDetected;
use App\Models\GoodsReceipt;
use App\Models\StockMovement;
use App\Support\InventoryCache;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use App\Models\User;

class GoodsReceiptService
{
    public function __construct(
        private readonly InventoryBalanceService $balances,
        private readonly InventoryCache $inventoryCache,
        private readonly FifoCostingService $fifoCosting,
        private readonly SupplierLedgerService $supplierLedger,
    ) {}

    public function list(array $filters, User $user): LengthAwarePaginator
    {
        return GoodsReceipt::with(['supplier:id,name', 'branch:id,name', 'warehouse:id,name,code', 'user:id,name'])
            ->where('vendor_id', $user->vendor_id)
            ->when($filters['branch_id'] ?? null, fn ($q, $v) => $q->where('branch_id', $v))
            ->when($filters['warehouse_id'] ?? null, fn ($q, $v) => $q->where('warehouse_id', $v))
            ->when($filters['supplier_id'] ?? null, fn ($q, $v) => $q->where('supplier_id', $v))
            ->when($filters['status'] ?? null, fn ($q, $v) => $q->where('status', $v))
            ->when($filters['date_from'] ?? null, fn ($q, $v) => $q->whereDate('date', '>=', $v))
            ->when($filters['date_to'] ?? null, fn ($q, $v) => $q->whereDate('date', '<=', $v))
            ->when($filters['search'] ?? null, fn ($q, $s) =>
                $q->where(fn ($q) => $q->where('reference', 'like', "%{$s}%")
                    ->orWhere('supplier_invoice_no', 'like', "%{$s}%"))
            )
            ->orderByDesc('date')
            ->orderByDesc('created_at')
            ->paginate($filters['per_page'] ?? 20);
    }

    public function create(array $data, User $user): GoodsReceipt
    {
        return DB::transaction(function () use ($data, $user) {
            $items = $data['items'];
            unset($data['items']);

            $total = collect($items)->sum(fn ($i) => $i['qty'] * $i['unit_cost']);

            $receipt = GoodsReceipt::create(array_merge($data, [
                'vendor_id' => $user->vendor_id,
                'user_id'   => $user->id,
                'total'     => $total,
            ]));

            foreach ($items as $item) {
                $receipt->items()->create([
                    'product_id' => $item['product_id'],
                    'qty'        => $item['qty'],
                    'unit_cost'  => $item['unit_cost'],
                    'total'      => round($item['qty'] * $item['unit_cost'], 2),
                ]);
            }

            $this->inventoryCache->invalidateWarehouse($user->vendor_id, $receipt->warehouse_id);

            return $receipt->load(['items.product:id,name,sku', 'supplier:id,name', 'branch:id,name', 'warehouse:id,name,code']);
        });
    }

    public function update(GoodsReceipt $receipt, array $data, User $user): GoodsReceipt
    {
        if ($receipt->status !== 'draft') {
            throw ValidationException::withMessages(['status' => ['Only draft receipts can be edited.']]);
        }

        return DB::transaction(function () use ($receipt, $data, $user) {
            $items = $data['items'] ?? null;
            unset($data['items']);

            if ($items !== null) {
                $receipt->items()->delete();
                $total = collect($items)->sum(fn ($i) => $i['qty'] * $i['unit_cost']);
                $data['total'] = $total;

                foreach ($items as $item) {
                    $receipt->items()->create([
                        'product_id' => $item['product_id'],
                        'qty'        => $item['qty'],
                        'unit_cost'  => $item['unit_cost'],
                        'total'      => round($item['qty'] * $item['unit_cost'], 2),
                    ]);
                }
            }

            $receipt->update($data);
            return $receipt->load(['items.product:id,name,sku', 'supplier:id,name', 'branch:id,name', 'warehouse:id,name,code']);
        });
    }

    public function post(GoodsReceipt $receipt, User $user): GoodsReceipt
    {
        if ($receipt->status !== 'draft') {
            throw ValidationException::withMessages(['status' => ['Only draft receipts can be posted.']]);
        }

        if ($receipt->items()->count() === 0) {
            throw ValidationException::withMessages(['items' => ['Receipt has no items.']]);
        }

        if (! $receipt->warehouse_id) {
            throw ValidationException::withMessages(['warehouse_id' => ['Receipt must be assigned to a warehouse before posting.']]);
        }

        return DB::transaction(function () use ($receipt, $user) {
            $receipt->load('items.product');

            foreach ($receipt->items as $item) {
                if (! $item->product || ! $item->product->track_stock) {
                    continue;
                }

                ['before' => $before, 'after' => $after] = $this->balances->apply(
                    $receipt->vendor_id,
                    $receipt->branch_id,
                    $receipt->warehouse_id,
                    $item->product_id,
                    (float) $item->qty,
                    (float) $item->unit_cost
                );

                $this->fifoCosting->addLayer(
                    $receipt->vendor_id,
                    $receipt->branch_id,
                    $receipt->warehouse_id,
                    $item->product_id,
                    (float) $item->qty,
                    (float) $item->unit_cost,
                    GoodsReceipt::class,
                    $receipt->id
                );

                StockMovement::create([
                    'vendor_id'       => $receipt->vendor_id,
                    'branch_id'       => $receipt->branch_id,
                    'warehouse_id'    => $receipt->warehouse_id,
                    'product_id'      => $item->product_id,
                    'user_id'         => $user->id,
                    'type'            => 'purchase',
                    'quantity'        => (float) $item->qty,
                    'quantity_before' => $before,
                    'quantity_after'  => $after,
                    'unit_cost'       => (float) $item->unit_cost,
                    'total_cost'      => round((float) $item->qty * (float) $item->unit_cost, 4),
                    'avg_cost_after'  => $this->balances->averageCost($receipt->warehouse_id, $item->product_id),
                    'reference_type'  => GoodsReceipt::class,
                    'reference_id'    => $receipt->id,
                    'note'            => "GR#{$receipt->reference}",
                ]);

                if ($item->product->low_stock_threshold !== null && $after <= $item->product->low_stock_threshold) {
                    LowStockDetected::dispatch($item->product, $receipt->branch_id, $after);
                }
            }

            $receipt->update([
                'status'    => 'posted',
                'posted_at' => now(),
            ]);

            // Supplier ledger entry (idempotent — will not duplicate)
            $this->supplierLedger->recordGoodsReceipt($receipt->fresh(), $user->id);

            $this->inventoryCache->invalidateWarehouse($receipt->vendor_id, $receipt->warehouse_id);
            $this->inventoryCache->invalidateMovements($receipt->vendor_id);

            return $receipt->fresh(['items.product:id,name,sku', 'supplier:id,name', 'branch:id,name', 'warehouse:id,name,code']);
        });
    }

    public function cancel(GoodsReceipt $receipt): GoodsReceipt
    {
        if ($receipt->status === 'posted') {
            throw ValidationException::withMessages(['status' => ['Posted receipts cannot be cancelled.']]);
        }

        $receipt->update(['status' => 'cancelled']);
        return $receipt;
    }

    public function delete(GoodsReceipt $receipt): void
    {
        if ($receipt->status === 'posted') {
            throw ValidationException::withMessages(['status' => ['Posted receipts cannot be deleted.']]);
        }

        $receipt->delete();
    }
}
