<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class ReconcileInventoryCosting extends Command
{
    protected $signature = 'inventory:reconcile-costing {--vendor_id=} {--tolerance=0.01}';
    protected $description = 'Reconcile inventory balances vs movements and COGS vs sale movements.';

    public function handle(): int
    {
        $vendorId = (string) $this->option('vendor_id');
        $tolerance = (float) $this->option('tolerance');

        $balanceIssues = $this->reconcileBalances($vendorId, $tolerance);
        $cogsIssues = $this->reconcileCogs($vendorId, $tolerance);
        $fifoLayerIssues = $this->reconcileFifoLayers($vendorId, $tolerance);

        if ($balanceIssues === 0 && $cogsIssues === 0 && $fifoLayerIssues === 0) {
            $this->info('Reconciliation passed: no material discrepancies found.');
            return self::SUCCESS;
        }

        $this->warn("Reconciliation finished with issues. balances={$balanceIssues}, cogs={$cogsIssues}, fifo_layers={$fifoLayerIssues}");
        return self::FAILURE;
    }

    private function reconcileBalances(string $vendorId, float $tolerance): int
    {
        $movementAgg = DB::table('stock_movements')
            ->selectRaw('vendor_id, warehouse_id, product_id, SUM(quantity) as movement_qty')
            ->when($vendorId !== '', fn ($q) => $q->where('vendor_id', $vendorId))
            ->groupBy('vendor_id', 'warehouse_id', 'product_id');

        $rows = DB::table('inventory_balances as ib')
            ->leftJoinSub($movementAgg, 'mv', function ($join) {
                $join->on('mv.vendor_id', '=', 'ib.vendor_id')
                    ->on('mv.warehouse_id', '=', 'ib.warehouse_id')
                    ->on('mv.product_id', '=', 'ib.product_id');
            })
            ->selectRaw('ib.vendor_id, ib.warehouse_id, ib.product_id, ib.on_hand_qty, COALESCE(mv.movement_qty, 0) as movement_qty')
            ->when($vendorId !== '', fn ($q) => $q->where('ib.vendor_id', $vendorId))
            ->get();

        $issues = 0;
        foreach ($rows as $row) {
            $delta = abs((float) $row->on_hand_qty - (float) $row->movement_qty);
            if ($delta > $tolerance) {
                $issues++;
                $this->line(sprintf(
                    'BALANCE_MISMATCH vendor=%s warehouse=%s product=%s balance=%0.4f movements=%0.4f delta=%0.4f',
                    $row->vendor_id,
                    $row->warehouse_id,
                    $row->product_id,
                    (float) $row->on_hand_qty,
                    (float) $row->movement_qty,
                    $delta
                ));
            }
        }

        return $issues;
    }

    private function reconcileCogs(string $vendorId, float $tolerance): int
    {
        $saleMovementAgg = DB::table('stock_movements')
            ->selectRaw('reference_id as order_id, product_id, SUM(total_cost) as movement_cogs')
            ->where('type', 'sale')
            ->where('reference_type', 'App\\Models\\Order')
            ->when($vendorId !== '', fn ($q) => $q->where('vendor_id', $vendorId))
            ->groupBy('reference_id', 'product_id');

        $rows = DB::table('order_items as oi')
            ->join('orders as o', 'o.id', '=', 'oi.order_id')
            ->leftJoinSub($saleMovementAgg, 'sm', function ($join) {
                $join->on('sm.order_id', '=', 'oi.order_id')
                    ->on('sm.product_id', '=', 'oi.product_id');
            })
            ->selectRaw('o.vendor_id, oi.order_id, oi.product_id, COALESCE(oi.cost_of_goods_sold, 0) as item_cogs, COALESCE(sm.movement_cogs, 0) as movement_cogs')
            ->when($vendorId !== '', fn ($q) => $q->where('o.vendor_id', $vendorId))
            ->get();

        $issues = 0;
        foreach ($rows as $row) {
            $delta = abs((float) $row->item_cogs - (float) $row->movement_cogs);
            if ($delta > $tolerance) {
                $issues++;
                $this->line(sprintf(
                    'COGS_MISMATCH vendor=%s order=%s product=%s item=%0.4f movement=%0.4f delta=%0.4f',
                    $row->vendor_id,
                    $row->order_id,
                    $row->product_id,
                    (float) $row->item_cogs,
                    (float) $row->movement_cogs,
                    $delta
                ));
            }
        }

        return $issues;
    }

    private function reconcileFifoLayers(string $vendorId, float $tolerance): int
    {
        $layerAgg = DB::table('inventory_cost_layers')
            ->selectRaw('vendor_id, warehouse_id, product_id, SUM(remaining_qty) as layer_remaining')
            ->when($vendorId !== '', fn ($q) => $q->where('vendor_id', $vendorId))
            ->groupBy('vendor_id', 'warehouse_id', 'product_id');

        $rows = DB::table('inventory_balances as ib')
            ->leftJoinSub($layerAgg, 'la', function ($join) {
                $join->on('la.vendor_id', '=', 'ib.vendor_id')
                    ->on('la.warehouse_id', '=', 'ib.warehouse_id')
                    ->on('la.product_id', '=', 'ib.product_id');
            })
            ->selectRaw('ib.vendor_id, ib.warehouse_id, ib.product_id, ib.on_hand_qty, COALESCE(la.layer_remaining, 0) as layer_remaining')
            ->when($vendorId !== '', fn ($q) => $q->where('ib.vendor_id', $vendorId))
            ->get();

        $issues = 0;
        foreach ($rows as $row) {
            $delta = abs((float) $row->on_hand_qty - (float) $row->layer_remaining);
            if ($delta > $tolerance) {
                $issues++;
                $this->line(sprintf(
                    'FIFO_LAYER_MISMATCH vendor=%s warehouse=%s product=%s on_hand=%0.4f layers=%0.4f delta=%0.4f',
                    $row->vendor_id,
                    $row->warehouse_id,
                    $row->product_id,
                    (float) $row->on_hand_qty,
                    (float) $row->layer_remaining,
                    $delta
                ));
            }
        }

        return $issues;
    }
}
