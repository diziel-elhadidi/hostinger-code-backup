<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_transfers', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('vendor_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('from_branch_id')->constrained('branches')->cascadeOnDelete();
            $table->foreignUlid('from_warehouse_id')->constrained('warehouses')->cascadeOnDelete();
            $table->foreignUlid('to_branch_id')->constrained('branches')->cascadeOnDelete();
            $table->foreignUlid('to_warehouse_id')->constrained('warehouses')->cascadeOnDelete();
            $table->foreignUlid('created_by')->constrained('users')->cascadeOnDelete();
            $table->string('reference');
            $table->enum('status', ['draft', 'approved', 'in_transit', 'received', 'cancelled'])->default('draft');
            $table->text('notes')->nullable();
            $table->timestamp('approved_at')->nullable();
            $table->timestamp('posted_at')->nullable();
            $table->timestamp('received_at')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['vendor_id', 'reference']);
            $table->index('vendor_id');
            $table->index(['vendor_id', 'status']);
            $table->index(['vendor_id', 'from_branch_id']);
            $table->index(['vendor_id', 'to_branch_id']);
            $table->index(['vendor_id', 'from_warehouse_id']);
            $table->index(['vendor_id', 'to_warehouse_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_transfers');
    }
};
