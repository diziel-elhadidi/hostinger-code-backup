<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_movements', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('vendor_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('branch_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('product_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('user_id')->constrained()->cascadeOnDelete();
            $table->enum('type', ['sale', 'return', 'purchase', 'adjustment', 'transfer_in', 'transfer_out']);
            $table->decimal('quantity', 8, 2);
            $table->decimal('quantity_before', 8, 2);
            $table->decimal('quantity_after', 8, 2);
            $table->string('reference_type')->nullable();
            $table->string('reference_id', 26)->nullable();
            $table->text('note')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index('vendor_id');
            $table->index(['vendor_id', 'product_id', 'branch_id']);
            $table->index(['vendor_id', 'type']);
            $table->index(['reference_type', 'reference_id']);
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_movements');
    }
};
