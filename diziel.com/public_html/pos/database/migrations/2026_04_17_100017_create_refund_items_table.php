<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('refund_items', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('refund_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('order_item_id')->constrained()->cascadeOnDelete();
            $table->decimal('quantity', 8, 2);
            $table->decimal('amount', 10, 2);
            $table->timestamps();

            $table->index('refund_id');
            $table->index('order_item_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('refund_items');
    }
};
