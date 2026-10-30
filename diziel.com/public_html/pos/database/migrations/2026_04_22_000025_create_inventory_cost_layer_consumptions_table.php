<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('inventory_cost_layer_consumptions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('vendor_id')->constrained('vendors')->cascadeOnDelete();
            $table->foreignUlid('warehouse_id')->constrained('warehouses')->cascadeOnDelete();
            $table->foreignUlid('product_id')->constrained('products')->cascadeOnDelete();
            $table->foreignUlid('layer_id')->constrained('inventory_cost_layers')->cascadeOnDelete();
            $table->foreignUlid('order_id')->nullable()->constrained('orders')->nullOnDelete();
            $table->foreignUlid('order_item_id')->nullable()->constrained('order_items')->nullOnDelete();
            $table->foreignUlid('stock_movement_id')->nullable()->constrained('stock_movements')->nullOnDelete();
            $table->decimal('consumed_qty', 12, 4);
            $table->decimal('unit_cost', 12, 4);
            $table->decimal('total_cost', 14, 4);
            $table->timestamps();

            $table->index(['vendor_id', 'warehouse_id', 'product_id'], 'iclc_vendor_wh_product_idx');
            $table->index(['stock_movement_id'], 'iclc_movement_idx');
            $table->index(['order_id', 'order_item_id'], 'iclc_order_item_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('inventory_cost_layer_consumptions');
    }
};
