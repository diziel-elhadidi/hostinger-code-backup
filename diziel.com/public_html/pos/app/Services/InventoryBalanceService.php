<?php

namespace App\Services;

use App\Models\InventoryBalance;
use Illuminate\Validation\ValidationException;

/**
 * Manages the inventory_balances materialized cache.
 * Every method MUST be called inside an existing DB transaction.
 */
class InventoryBalanceService
{
    public function updateAverageCost(string $productId, string $warehouseId, float $qty, float $unitCost): float
    {
        $balance = InventoryBalance::where('warehouse_id', $warehouseId)
            ->where('product_id', $productId)
            ->lockForUpdate()
            ->first();

        $oldQty = $balance ? (float) $balance->on_hand_qty : 0.0;
        $oldAvg = $balance ? (float) $balance->average_cost : 0.0;
        $totalQty = $oldQty + $qty;

        if ($qty <= 0 || $unitCost <= 0 || $totalQty <= 0) {
            return $oldAvg;
        }

        $newAvg = $this->round4((($oldQty * $oldAvg) + ($qty * $unitCost)) / $totalQty);

        if ($balance) {
            $balance->update(['average_cost' => $newAvg]);
        }

        return $newAvg;
    }

    /**
     * Apply a quantity delta (positive = in, negative = out) to the balance
     * for a given (warehouse, product) pair.
     *
     * For inbound movements (qtyDelta > 0), pass unitCost so the weighted
     * average cost is recalculated. For outbound pass 0 — cost is unchanged.
     *
     * Returns the balance's quantity_before (for recording on the movement row).
     */
    public function apply(
        string $vendorId,
        string $branchId,
        string $warehouseId,
        string $productId,
        float  $qtyDelta,
        float  $unitCost = 0.0
    ): array {
        $balance = InventoryBalance::where('warehouse_id', $warehouseId)
            ->where('product_id', $productId)
            ->lockForUpdate()
            ->first();

        $before = $balance ? (float) $balance->on_hand_qty : 0.0;
        $after  = $before + $qtyDelta;

        if ($after < -0.0001) {
            throw ValidationException::withMessages([
                'stock' => ['Operation would result in negative stock.'],
            ]);
        }

        if (abs($after) < 0.0001) {
            $after = 0.0;
        }

        $newCost = $balance ? (float) $balance->average_cost : 0.0;

        // Weighted-average cost recalculation (inbound only)
        if ($qtyDelta > 0 && $unitCost > 0) {
            $existingValue = $before * $newCost;
            $inboundValue  = $qtyDelta * $unitCost;
            $totalQty      = $before + $qtyDelta;
            $newCost = $totalQty > 0
                ? $this->round4(($existingValue + $inboundValue) / $totalQty)
                : $unitCost;
        }

        if ($balance) {
            $balance->update([
                'on_hand_qty'      => $this->round4($after),
                'average_cost'     => $this->round4($newCost),
                'last_movement_at' => now(),
            ]);
        } else {
            InventoryBalance::create([
                'vendor_id'        => $vendorId,
                'branch_id'        => $branchId,
                'warehouse_id'     => $warehouseId,
                'product_id'       => $productId,
                'on_hand_qty'      => $this->round4($after),
                'reserved_qty'     => 0,
                'average_cost'     => $this->round4($newCost > 0 ? $newCost : $unitCost),
                'last_movement_at' => now(),
            ]);
        }

        return ['before' => $before, 'after' => $after];
    }

    /**
     * Transfer-in rule: keep destination average cost unchanged unless stock is empty.
     */
    public function applyTransferIn(
        string $vendorId,
        string $branchId,
        string $warehouseId,
        string $productId,
        float $qtyDelta,
        float $sourceUnitCost
    ): array {
        $balance = InventoryBalance::where('warehouse_id', $warehouseId)
            ->where('product_id', $productId)
            ->lockForUpdate()
            ->first();

        $before = $balance ? (float) $balance->on_hand_qty : 0.0;
        $after = $before + $qtyDelta;
        if ($after < -0.0001) {
            throw ValidationException::withMessages([
                'stock' => ['Transfer would result in negative stock.'],
            ]);
        }
        if (abs($after) < 0.0001) {
            $after = 0.0;
        }
        $existingAvg = $balance ? (float) $balance->average_cost : 0.0;
        $targetAvg = $before <= 0 ? $this->round4($sourceUnitCost) : $this->round4($existingAvg);

        if ($balance) {
            $balance->update([
                'on_hand_qty' => $this->round4($after),
                'average_cost' => $targetAvg,
                'last_movement_at' => now(),
            ]);
        } else {
            InventoryBalance::create([
                'vendor_id' => $vendorId,
                'branch_id' => $branchId,
                'warehouse_id' => $warehouseId,
                'product_id' => $productId,
                'on_hand_qty' => $this->round4($after),
                'reserved_qty' => 0,
                'average_cost' => $this->round4($sourceUnitCost),
                'last_movement_at' => now(),
            ]);
        }

        return ['before' => $before, 'after' => $after];
    }

    /** Returns the current on-hand quantity without locking. */
    public function onHand(string $warehouseId, string $productId): float
    {
        return (float) InventoryBalance::where('warehouse_id', $warehouseId)
            ->where('product_id', $productId)
            ->value('on_hand_qty');
    }

    /** Returns the current weighted-average cost for a product in a warehouse. */
    public function averageCost(string $warehouseId, string $productId): float
    {
        return (float) InventoryBalance::where('warehouse_id', $warehouseId)
            ->where('product_id', $productId)
            ->value('average_cost');
    }

    public function available(string $warehouseId, string $productId): float
    {
        $balance = InventoryBalance::where('warehouse_id', $warehouseId)
            ->where('product_id', $productId)
            ->first();

        if (! $balance) {
            return 0.0;
        }

        return (float) $balance->on_hand_qty - (float) $balance->reserved_qty;
    }

    private function round4(float $value): float
    {
        return round($value, 4);
    }
}
