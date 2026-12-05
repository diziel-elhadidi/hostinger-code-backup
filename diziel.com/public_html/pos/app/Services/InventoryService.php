<?php

namespace App\Services;

use App\Events\LowStockDetected;
use App\Models\InventoryBalance;
use App\Models\InventoryCostLayer;
use App\Models\InventoryCostLayerConsumption;
use App\Models\Product;
use App\Models\StockMovement;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Support\Facades\DB;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

class InventoryService
{
    public function __construct(private readonly InventoryBalanceService $balances) {}

    // ─────────────────────────────────────────────
    // Current stock per product (from inventory_balances)
    // ─────────────────────────────────────────────

    public function currentStock(array $filters, User $user): LengthAwarePaginator
    {
        $vendorId    = $user->vendor_id;
        $branchId    = $filters['branch_id']    ?? null;
        $warehouseId = $filters['warehouse_id'] ?? null;

        return Product::where('vendor_id', $vendorId)
            ->where('track_stock', true)
            ->with('category:id,name')
            ->withSum(
                [
                    'inventoryBalances as current_stock' => fn ($q) => $q
                        ->when($branchId,    fn ($q) => $q->where('branch_id', $branchId))
                        ->when($warehouseId, fn ($q) => $q->where('warehouse_id', $warehouseId)),
                ],
                'on_hand_qty'
            )
            ->withAvg(
                [
                    'inventoryBalances as average_cost' => fn ($q) => $q
                        ->when($branchId,    fn ($q) => $q->where('branch_id', $branchId))
                        ->when($warehouseId, fn ($q) => $q->where('warehouse_id', $warehouseId)),
                ],
                'average_cost'
            )
            ->when(
                $filters['search'] ?? null,
                fn ($q, $s) => $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")->orWhere('sku', $s))
            )
            ->when(
                $filters['category_id'] ?? null,
                fn ($q, $id) => $q->where('category_id', $id)
            )
            ->orderBy('name')
            ->paginate($filters['per_page'] ?? 20);
    }

    // ─────────────────────────────────────────────
    // Stock by warehouse (for /inventory/warehouses)
    // ─────────────────────────────────────────────

    public function warehouseStock(array $filters, User $user): LengthAwarePaginator
    {
        return InventoryBalance::with([
            'product:id,name,sku,unit,low_stock_threshold',
            'warehouse:id,name,code,type',
            'branch:id,name',
        ])
            ->where('vendor_id', $user->vendor_id)
            ->when($filters['branch_id']    ?? null, fn ($q, $v) => $q->where('branch_id', $v))
            ->when($filters['warehouse_id'] ?? null, fn ($q, $v) => $q->where('warehouse_id', $v))
            ->when($filters['product_id']   ?? null, fn ($q, $v) => $q->where('product_id', $v))
            ->when($filters['search'] ?? null, fn ($q, $s) =>
                $q->whereHas('product', fn ($q) =>
                    $q->where('name', 'like', "%{$s}%")->orWhere('sku', $s)
                )
            )
            ->when(isset($filters['low_stock']) && $filters['low_stock'], fn ($q) =>
                $q->whereHas('product', fn ($q) => $q->whereNotNull('low_stock_threshold'))
                  ->whereColumn('on_hand_qty', '<=', DB::raw('(SELECT low_stock_threshold FROM products WHERE products.id = inventory_balances.product_id)'))
            )
            ->orderBy('on_hand_qty')
            ->paginate($filters['per_page'] ?? 50);
    }

    // ─────────────────────────────────────────────
    // Low stock alerts
    // ─────────────────────────────────────────────

    public function lowStock(array $filters, User $user): Collection
    {
        return $this->stockBaseQuery($user->vendor_id, $filters['branch_id'] ?? null, $filters['warehouse_id'] ?? null)
            ->whereNotNull('low_stock_threshold')
            ->havingRaw('COALESCE(current_stock, 0) <= low_stock_threshold')
            ->orderBy('name')
            ->get()
            ->values();
    }

    // ─────────────────────────────────────────────
    // Stock movements history
    // ─────────────────────────────────────────────

    public function movements(array $filters, User $user): LengthAwarePaginator
    {
        return StockMovement::with([
            'product:id,name,sku',
            'warehouse:id,name,code',
            'user:id,name',
        ])
            ->select([
                'id',
                'vendor_id',
                'branch_id',
                'warehouse_id',
                'product_id',
                'user_id',
                'type',
                'quantity',
                'quantity_before',
                'quantity_after',
                'unit_cost',
                'total_cost',
                'avg_cost_after',
                'reference_type',
                'reference_id',
                'note',
                'created_at',
            ])
            ->where('vendor_id', $user->vendor_id)
            ->when($filters['branch_id']    ?? null, fn ($q, $v) => $q->where('branch_id', $v))
            ->when($filters['warehouse_id'] ?? null, fn ($q, $v) => $q->where('warehouse_id', $v))
            ->when($filters['product_id']   ?? null, fn ($q, $v) => $q->where('product_id', $v))
            ->when($filters['type']         ?? null, fn ($q, $v) => $q->where('type', $v))
            ->when(
                ($filters['date_from'] ?? null) || ($filters['date_to'] ?? null),
                function ($q) use ($filters) {
                    $from = $filters['date_from'] ?? '1970-01-01';
                    $to = $filters['date_to'] ?? now()->toDateString();
                    $q->whereBetween('created_at', [$from . ' 00:00:00', $to . ' 23:59:59']);
                }
            )
            ->orderByDesc('created_at')
            ->paginate($filters['per_page'] ?? 30);
    }

    // ─────────────────────────────────────────────
    // Audit / health check
    // ─────────────────────────────────────────────

    public function audit(array $filters, User $user): array
    {
        $vendorId    = $user->vendor_id;
        $branchId    = $filters['branch_id'] ?? null;
        $warehouseId = $filters['warehouse_id'] ?? null;

        $products = $this->stockBaseQuery($vendorId, $branchId, $warehouseId)->get();

        $summary  = ['total' => 0, 'ok' => 0, 'low' => 0, 'out' => 0, 'negative' => 0];
        $negative = [];

        foreach ($products as $p) {
            $stock = $this->stockLevel($p);
            $summary['total']++;

            if ($stock < 0) {
                $summary['negative']++;
                $negative[] = [
                    'id'            => $p->id,
                    'name'          => $p->name,
                    'sku'           => $p->sku,
                    'current_stock' => $stock,
                ];
            } elseif ($stock === 0.0) {
                $summary['out']++;
            } elseif ($p->low_stock_threshold !== null && $stock <= $p->low_stock_threshold) {
                $summary['low']++;
            } else {
                $summary['ok']++;
            }
        }

        $integrity = $this->integrityCheck($vendorId, $branchId, $warehouseId);

        return [
            'summary'          => $summary,
            'negative_stock'   => $negative,
            'integrity_issues' => $integrity,
            'healthy'          => empty($negative) && empty($integrity),
        ];
    }

    // ─────────────────────────────────────────────
    // Quick purchase (legacy endpoint)
    // ─────────────────────────────────────────────

    public function purchase(array $data, User $user): StockMovement
    {
        return DB::transaction(function () use ($data, $user) {
            $warehouseId = $data['warehouse_id'] ?? $this->defaultWarehouseId($data['branch_id'], $user->vendor_id);

            ['before' => $before, 'after' => $after] = $this->balances->apply(
                $user->vendor_id,
                $data['branch_id'],
                $warehouseId,
                $data['product_id'],
                (float) $data['quantity'],
                (float) ($data['unit_cost'] ?? 0)
            );

            $movementUnitCost = (float) ($data['unit_cost'] ?? 0);

            return StockMovement::create([
                'vendor_id'       => $user->vendor_id,
                'branch_id'       => $data['branch_id'],
                'warehouse_id'    => $warehouseId,
                'product_id'      => $data['product_id'],
                'user_id'         => $user->id,
                'type'            => 'purchase',
                'quantity'        => (float) $data['quantity'],
                'quantity_before' => $before,
                'quantity_after'  => $after,
                'unit_cost'       => $movementUnitCost,
                'total_cost'      => round((float) $data['quantity'] * $movementUnitCost, 4),
                'avg_cost_after'  => $this->balances->averageCost($warehouseId, $data['product_id']),
                'note'            => $data['note'] ?? null,
            ]);
        });
    }

    // ─────────────────────────────────────────────
    // Quick adjustment (legacy endpoint)
    // ─────────────────────────────────────────────

    public function adjust(array $data, User $user): StockMovement
    {
        $movement = DB::transaction(function () use ($data, $user) {
            $warehouseId = $data['warehouse_id'] ?? $this->defaultWarehouseId($data['branch_id'], $user->vendor_id);
            $delta       = (float) $data['quantity'];
            $currentQty  = $this->balances->onHand($warehouseId, $data['product_id']);

            if ($currentQty + $delta < 0 && empty($data['allow_negative'])) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'quantity' => [
                        "Adjustment would result in negative stock (" . ($currentQty + $delta) . "). "
                        . "Current stock: {$currentQty}. Pass allow_negative=true to override.",
                    ],
                ]);
            }

            ['before' => $before, 'after' => $after] = $this->balances->apply(
                $user->vendor_id,
                $data['branch_id'],
                $warehouseId,
                $data['product_id'],
                $delta
            );

            $movementUnitCost = $this->balances->averageCost($warehouseId, $data['product_id']);

            return StockMovement::create([
                'vendor_id'       => $user->vendor_id,
                'branch_id'       => $data['branch_id'],
                'warehouse_id'    => $warehouseId,
                'product_id'      => $data['product_id'],
                'user_id'         => $user->id,
                'type'            => 'adjustment',
                'quantity'        => $delta,
                'quantity_before' => $before,
                'quantity_after'  => $after,
                'unit_cost'       => $movementUnitCost,
                'total_cost'      => round(abs($delta) * $movementUnitCost, 4),
                'avg_cost_after'  => $this->balances->averageCost($warehouseId, $data['product_id']),
                'note'            => $data['note'] ?? null,
            ]);
        });

        if ((float) $movement->quantity < 0) {
            $product = Product::find($data['product_id']);
            $after   = (float) $movement->quantity_after;
            if ($product && $product->low_stock_threshold !== null && $after <= $product->low_stock_threshold) {
                LowStockDetected::dispatch($product, $data['branch_id'], $after);
            }
        }

        return $movement;
    }

    // ─────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────

    private function stockBaseQuery(string $vendorId, ?string $branchId, ?string $warehouseId = null): Builder
    {
        return Product::where('vendor_id', $vendorId)
            ->where('track_stock', true)
            ->withSum(
                [
                    'inventoryBalances as current_stock' => fn ($q) => $q
                        ->when($branchId,    fn ($q) => $q->where('branch_id', $branchId))
                        ->when($warehouseId, fn ($q) => $q->where('warehouse_id', $warehouseId)),
                ],
                'on_hand_qty'
            );
    }

    private function stockLevel(Product $product): float
    {
        return (float) ($product->current_stock ?? 0);
    }

    private function defaultWarehouseId(string $branchId, string $vendorId): string
    {
        $id = Warehouse::where('vendor_id', $vendorId)
            ->where('branch_id', $branchId)
            ->where('is_default', true)
            ->value('id');

        if (! $id) {
            $id = Warehouse::where('vendor_id', $vendorId)
                ->where('branch_id', $branchId)
                ->value('id');
        }

        if (! $id) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'warehouse_id' => ['No warehouse found for this branch. Create one first.'],
            ]);
        }

        return $id;
    }

    /**
     * Compares inventory_balances.on_hand_qty against SUM(movements.quantity)
     * per (warehouse, product) pair. Discrepancy = row was edited directly in DB.
     */
    private function integrityCheck(string $vendorId, ?string $branchId, ?string $warehouseId): array
    {
        $movementSums = StockMovement::where('vendor_id', $vendorId)
            ->when($branchId,    fn ($q) => $q->where('branch_id', $branchId))
            ->when($warehouseId, fn ($q) => $q->where('warehouse_id', $warehouseId))
            ->selectRaw('warehouse_id, product_id, SUM(quantity) as total_qty, COUNT(*) as cnt')
            ->groupBy('warehouse_id', 'product_id')
            ->get()
            ->keyBy(fn ($r) => $r->warehouse_id . ':' . $r->product_id);

        $balances = InventoryBalance::where('vendor_id', $vendorId)
            ->when($branchId,    fn ($q) => $q->where('branch_id', $branchId))
            ->when($warehouseId, fn ($q) => $q->where('warehouse_id', $warehouseId))
            ->with('product:id,name,sku', 'warehouse:id,name,code')
            ->get();

        $issues = [];

        foreach ($balances as $bal) {
            $key = $bal->warehouse_id . ':' . $bal->product_id;
            $agg = $movementSums->get($key);
            if (! $agg) {
                continue;
            }

            $computed = round((float) $agg->total_qty, 4);
            $recorded = round((float) $bal->on_hand_qty, 4);

            if (abs($computed - $recorded) > 0.01) {
                $issues[] = [
                    'product_id'     => $bal->product_id,
                    'product_name'   => $bal->product?->name,
                    'product_sku'    => $bal->product?->sku,
                    'warehouse_id'   => $bal->warehouse_id,
                    'warehouse_name' => $bal->warehouse?->name,
                    'computed_stock' => $computed,
                    'balance_stock'  => $recorded,
                    'discrepancy'    => round($computed - $recorded, 4),
                    'movement_count' => (int) $agg->cnt,
                ];
            }
        }

        return $issues;
    }

    public function costLayers(array $filters, User $user): LengthAwarePaginator
    {
        return InventoryCostLayer::with([
            'product:id,name,sku',
            'warehouse:id,name,code',
            'branch:id,name',
        ])
            ->where('vendor_id', $user->vendor_id)
            ->when($filters['branch_id'] ?? null, fn ($q, $v) => $q->where('branch_id', $v))
            ->when($filters['warehouse_id'] ?? null, fn ($q, $v) => $q->where('warehouse_id', $v))
            ->when($filters['product_id'] ?? null, fn ($q, $v) => $q->where('product_id', $v))
            ->when(
                ($filters['date_from'] ?? null) || ($filters['date_to'] ?? null),
                function ($q) use ($filters) {
                    $from = $filters['date_from'] ?? '1970-01-01';
                    $to = $filters['date_to'] ?? now()->toDateString();
                    $q->whereBetween('created_at', [$from . ' 00:00:00', $to . ' 23:59:59']);
                }
            )
            ->when($filters['search'] ?? null, function ($q, $s) {
                $q->whereHas('product', fn ($x) => $x->where('name', 'like', "%{$s}%")->orWhere('sku', 'like', "%{$s}%"));
            })
            ->orderByDesc('created_at')
            ->paginate($filters['per_page'] ?? 20);
    }

    public function layerConsumptions(string $layerId, User $user): LengthAwarePaginator
    {
        return InventoryCostLayerConsumption::with(['stockMovement:id,type,reference_type,reference_id,created_at'])
            ->where('vendor_id', $user->vendor_id)
            ->where('layer_id', $layerId)
            ->orderByDesc('created_at')
            ->paginate(50);
    }
}
