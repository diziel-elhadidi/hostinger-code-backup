<?php

use App\Models\Order;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (! Schema::hasColumn('orders', 'warehouse_id')) {
                $table->foreignUlid('warehouse_id')
                    ->nullable()
                    ->after('branch_id')
                    ->constrained('warehouses')
                    ->nullOnDelete();
                $table->index(['vendor_id', 'warehouse_id']);
            }
        });

        // Backfill order warehouse from earliest sale stock movement for that order.
        $saleType = 'sale';
        $orderClass = Order::class;
        $rows = DB::table('stock_movements')
            ->select('reference_id', DB::raw('MIN(created_at) as first_movement_at'))
            ->where('type', $saleType)
            ->where('reference_type', $orderClass)
            ->whereNotNull('warehouse_id')
            ->groupBy('reference_id')
            ->get();

        foreach ($rows as $row) {
            $warehouseId = DB::table('stock_movements')
                ->where('reference_id', $row->reference_id)
                ->where('reference_type', $orderClass)
                ->where('type', $saleType)
                ->whereNotNull('warehouse_id')
                ->orderBy('created_at')
                ->value('warehouse_id');

            if (! $warehouseId) {
                continue;
            }

            DB::table('orders')
                ->where('id', $row->reference_id)
                ->whereNull('warehouse_id')
                ->update(['warehouse_id' => $warehouseId]);
        }

        // Transitional compatibility: keep column, but no longer required.
        if (Schema::hasColumn('orders', 'device_id')) {
            if (in_array(Schema::getConnection()->getDriverName(), ['mysql', 'mariadb'], true)) {
                DB::statement('ALTER TABLE orders MODIFY COLUMN device_id CHAR(26) NULL');
            } else {
                Schema::table('orders', function (Blueprint $table) {
                    $table->foreignUlid('device_id')->nullable()->change();
                });
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('orders', 'device_id')) {
            if (in_array(Schema::getConnection()->getDriverName(), ['mysql', 'mariadb'], true)) {
                DB::statement('ALTER TABLE orders MODIFY COLUMN device_id CHAR(26) NOT NULL');
            } else {
                Schema::table('orders', function (Blueprint $table) {
                    $table->foreignUlid('device_id')->nullable(false)->change();
                });
            }
        }

        Schema::table('orders', function (Blueprint $table) {
            if (Schema::hasColumn('orders', 'warehouse_id')) {
                $table->dropForeign(['warehouse_id']);
                $table->dropIndex('orders_vendor_id_warehouse_id_index');
                $table->dropColumn('warehouse_id');
            }
        });
    }
};
