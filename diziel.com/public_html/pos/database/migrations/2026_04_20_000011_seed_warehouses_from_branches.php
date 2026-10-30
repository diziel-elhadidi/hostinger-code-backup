<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Data migration: creates one default warehouse per branch, then back-fills
 * warehouse_id on existing movements / receipts / adjustments, and seeds the
 * inventory_balances table from the movement totals.
 */
return new class extends Migration
{
    public function up(): void
    {
        $branches = DB::table('branches')->whereNull('deleted_at')->get();

        foreach ($branches as $branch) {
            $warehouseId = (string) Str::ulid();

            DB::table('warehouses')->insert([
                'id'         => $warehouseId,
                'vendor_id'  => $branch->vendor_id,
                'branch_id'  => $branch->id,
                'code'       => 'WH-' . strtoupper(substr($branch->id, -6)),
                'name'       => $branch->name . ' Warehouse',
                'type'       => 'main',
                'is_default' => true,
                'is_active'  => true,
                'notes'      => null,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            DB::table('stock_movements')
                ->where('branch_id', $branch->id)
                ->whereNull('warehouse_id')
                ->update(['warehouse_id' => $warehouseId]);

            DB::table('goods_receipts')
                ->where('branch_id', $branch->id)
                ->whereNull('warehouse_id')
                ->update(['warehouse_id' => $warehouseId]);

            DB::table('stock_adjustments')
                ->where('branch_id', $branch->id)
                ->whereNull('warehouse_id')
                ->update(['warehouse_id' => $warehouseId]);

            // Seed inventory_balances from movement sums
            $rows = DB::table('stock_movements')
                ->where('warehouse_id', $warehouseId)
                ->selectRaw('vendor_id, branch_id, warehouse_id, product_id, SUM(quantity) as qty, MAX(created_at) as moved_at')
                ->groupBy('vendor_id', 'branch_id', 'warehouse_id', 'product_id')
                ->get();

            foreach ($rows as $row) {
                $cost = (float) DB::table('products')->where('id', $row->product_id)->value('cost') ?? 0.0;

                $exists = DB::table('inventory_balances')
                    ->where('warehouse_id', $row->warehouse_id)
                    ->where('product_id', $row->product_id)
                    ->exists();

                if ($exists) {
                    DB::table('inventory_balances')
                        ->where('warehouse_id', $row->warehouse_id)
                        ->where('product_id', $row->product_id)
                        ->update([
                            'on_hand_qty'      => (float) $row->qty,
                            'average_cost'     => $cost,
                            'last_movement_at' => $row->moved_at,
                            'updated_at'       => now(),
                        ]);
                } else {
                    DB::table('inventory_balances')->insert([
                        'id'               => (string) Str::ulid(),
                        'vendor_id'        => $row->vendor_id,
                        'branch_id'        => $row->branch_id,
                        'warehouse_id'     => $row->warehouse_id,
                        'product_id'       => $row->product_id,
                        'on_hand_qty'      => (float) $row->qty,
                        'reserved_qty'     => 0,
                        'average_cost'     => $cost,
                        'last_movement_at' => $row->moved_at,
                        'created_at'       => now(),
                        'updated_at'       => now(),
                    ]);
                }
            }
        }
    }

    public function down(): void
    {
        DB::table('inventory_balances')->truncate();
        DB::table('stock_movements')->update(['warehouse_id' => null]);
        DB::table('goods_receipts')->update(['warehouse_id' => null]);
        DB::table('stock_adjustments')->update(['warehouse_id' => null]);
        DB::table('warehouses')->truncate();
    }
};
