<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('menu_product_configs', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('vendor_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('menu_id')->constrained('vendor_menus')->cascadeOnDelete();
            $table->foreignUlid('product_id')->constrained()->cascadeOnDelete();

            // Per-product overlay over the live POS product (name/image/category/price
            // are read live from `products`, never duplicated here).
            $table->decimal('menu_price', 12, 2)->nullable();
            $table->boolean('is_visible')->default(true);
            $table->unsignedInteger('display_order')->default(0);

            $table->timestamps();

            $table->unique(['menu_id', 'product_id']);
            $table->index('vendor_id');
            $table->index(['menu_id', 'display_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('menu_product_configs');
    }
};
