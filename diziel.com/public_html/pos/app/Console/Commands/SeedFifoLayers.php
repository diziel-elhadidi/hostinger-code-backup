<?php

namespace App\Console\Commands;

use App\Models\InventoryBalance;
use App\Models\InventoryCostLayer;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class SeedFifoLayers extends Command
{
    protected $signature = 'inventory:seed-fifo-layers {--vendor_id=}';
    protected $description = 'Backfill opening FIFO layers from current inventory balances when missing.';

    public function handle(): int
    {
        $vendorId = (string) $this->option('vendor_id');
        $created = 0;

        DB::transaction(function () use ($vendorId, &$created) {
            InventoryBalance::query()
                ->when($vendorId !== '', fn ($q) => $q->where('vendor_id', $vendorId))
                ->where('on_hand_qty', '>', 0)
                ->orderBy('vendor_id')
                ->orderBy('warehouse_id')
                ->orderBy('product_id')
                ->lockForUpdate()
                ->chunk(500, function ($balances) use (&$created) {
                    foreach ($balances as $balance) {
                        $exists = InventoryCostLayer::where('vendor_id', $balance->vendor_id)
                            ->where('warehouse_id', $balance->warehouse_id)
                            ->where('product_id', $balance->product_id)
                            ->exists();
                        if ($exists) {
                            continue;
                        }

                        InventoryCostLayer::create([
                            'vendor_id' => $balance->vendor_id,
                            'branch_id' => $balance->branch_id,
                            'warehouse_id' => $balance->warehouse_id,
                            'product_id' => $balance->product_id,
                            'original_qty' => round((float) $balance->on_hand_qty, 4),
                            'remaining_qty' => round((float) $balance->on_hand_qty, 4),
                            'unit_cost' => round((float) $balance->average_cost, 4),
                            'reference_type' => 'opening_balance',
                            'reference_id' => null,
                        ]);
                        $created++;
                    }
                });
        });

        $this->info("FIFO layer seeding completed. Created layers: {$created}");
        return self::SUCCESS;
    }
}
