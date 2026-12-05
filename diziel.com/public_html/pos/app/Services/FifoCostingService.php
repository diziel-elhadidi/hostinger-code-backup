<?php

namespace App\Services;

use App\Models\InventoryCostLayer;
use App\Models\InventoryCostLayerConsumption;
use Illuminate\Validation\ValidationException;

class FifoCostingService
{
    public function __construct(private readonly InventoryBalanceService $balances) {}

    public function addLayer(
        string $vendorId,
        string $branchId,
        string $warehouseId,
        string $productId,
        float $qty,
        float $unitCost,
        ?string $referenceType = null,
        ?string $referenceId = null
    ): void {
        if ($qty <= 0 || $unitCost <= 0) {
            return;
        }

        InventoryCostLayer::create([
            'vendor_id' => $vendorId,
            'branch_id' => $branchId,
            'warehouse_id' => $warehouseId,
            'product_id' => $productId,
            'original_qty' => round($qty, 4),
            'remaining_qty' => round($qty, 4),
            'unit_cost' => round($unitCost, 4),
            'reference_type' => $referenceType,
            'reference_id' => $referenceId,
        ]);
    }

    public function consumeOutbound(
        string $vendorId,
        string $warehouseId,
        string $productId,
        float $qty,
        ?string $orderId = null
    ): array
    {
        if ($qty <= 0) {
            return ['unit_cost' => 0.0, 'total_cost' => 0.0, 'batches' => []];
        }

        $remaining = $qty;
        $totalCost = 0.0;
        $batches = [];

        $layers = InventoryCostLayer::where('warehouse_id', $warehouseId)
            ->where('product_id', $productId)
            ->where('remaining_qty', '>', 0)
            ->orderBy('created_at')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        foreach ($layers as $layer) {
            if ($remaining <= 0) {
                break;
            }

            $layerRemaining = (float) $layer->remaining_qty;
            if ($layerRemaining <= 0) {
                continue;
            }

            $take = min($remaining, $layerRemaining);
            $remaining -= $take;
            $totalCost += $take * (float) $layer->unit_cost;
            $newRemaining = round($layerRemaining - $take, 4);

            if ($newRemaining < -0.0001) {
                throw ValidationException::withMessages([
                    'stock' => ['FIFO layer remaining quantity cannot be negative.'],
                ]);
            }

            $layer->update([
                'remaining_qty' => max(0, $newRemaining),
            ]);

            $batches[] = [
                'layer_id' => $layer->id,
                'consumed_qty' => round($take, 4),
                'unit_cost' => round((float) $layer->unit_cost, 4),
                'total_cost' => round($take * (float) $layer->unit_cost, 4),
                'source' => 'fifo',
            ];
        }

        if ($remaining > 0) {
            $fallbackUnitCost = $this->balances->averageCost($warehouseId, $productId);
            $fallbackQty = round($remaining, 4);
            $fallbackTotal = round($fallbackQty * $fallbackUnitCost, 4);
            $totalCost += $fallbackTotal;
            $batches[] = [
                'layer_id' => null,
                'consumed_qty' => $fallbackQty,
                'unit_cost' => round($fallbackUnitCost, 4),
                'total_cost' => $fallbackTotal,
                'source' => 'wac_fallback',
            ];
        }

        $unitCost = $qty > 0 ? round($totalCost / $qty, 4) : 0.0;

        return [
            'unit_cost' => $unitCost,
            'total_cost' => round($totalCost, 4),
            'batches' => $batches,
        ];
    }

    public function recordConsumptionBatches(
        string $vendorId,
        string $warehouseId,
        string $productId,
        array $batches,
        ?string $orderId = null,
        ?string $orderItemId = null,
        ?string $stockMovementId = null
    ): void {
        foreach ($batches as $batch) {
            if (($batch['source'] ?? '') !== 'fifo' || empty($batch['layer_id'])) {
                continue;
            }

            InventoryCostLayerConsumption::create([
                'vendor_id' => $vendorId,
                'warehouse_id' => $warehouseId,
                'product_id' => $productId,
                'layer_id' => $batch['layer_id'],
                'order_id' => $orderId,
                'order_item_id' => $orderItemId,
                'stock_movement_id' => $stockMovementId,
                'consumed_qty' => $batch['consumed_qty'],
                'unit_cost' => $batch['unit_cost'],
                'total_cost' => $batch['total_cost'],
            ]);
        }
    }

    public function consumeForSale(string $warehouseId, string $productId, float $qty): array
    {
        $result = $this->consumeOutbound('', $warehouseId, $productId, $qty);
        return [
            'unit_cost' => $result['unit_cost'],
            'total_cost' => $result['total_cost'],
        ];
    }
}
