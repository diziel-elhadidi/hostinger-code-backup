<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('inventory_cost_layers', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('vendor_id')->constrained('vendors')->cascadeOnDelete();
            $table->foreignUlid('branch_id')->constrained('branches')->cascadeOnDelete();
            $table->foreignUlid('warehouse_id')->constrained('warehouses')->cascadeOnDelete();
            $table->foreignUlid('product_id')->constrained('products')->cascadeOnDelete();
            $table->decimal('original_qty', 12, 4);
            $table->decimal('remaining_qty', 12, 4);
            $table->decimal('unit_cost', 12, 4);
            $table->string('reference_type')->nullable();
            $table->string('reference_id', 26)->nullable();
            $table->timestamps();

            $table->index(['vendor_id', 'warehouse_id', 'product_id', 'created_at'], 'icl_vendor_wh_product_created_idx');
            $table->index(['warehouse_id', 'product_id', 'remaining_qty'], 'icl_wh_product_remaining_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('inventory_cost_layers');
    }
};
