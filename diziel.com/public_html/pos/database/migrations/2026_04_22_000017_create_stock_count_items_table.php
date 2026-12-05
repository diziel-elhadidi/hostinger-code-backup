<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_count_items', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('stock_count_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('product_id')->constrained()->cascadeOnDelete();
            $table->decimal('system_qty', 12, 4)->default(0);
            $table->decimal('counted_qty', 12, 4)->default(0);
            $table->decimal('variance_qty', 12, 4)->default(0);
            $table->timestamps();

            $table->index('stock_count_id');
            $table->index('product_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_count_items');
    }
};
