<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->id();

            $table->foreignId('user_id')->constrained()->cascadeOnDelete();

            // Order status: pending, confirmed, processing, completed, cancelled
            $table->string('status', 50)->default('pending');

            // Totals (stored for historical accuracy)
            $table->decimal('total_amount', 12, 2)->default(0);

            // Shipping info
            $table->text('shipping_address')->nullable();
            $table->string('phone')->nullable();

            // Notes from user
            $table->text('notes')->nullable();

            $table->timestamps();

            // Indexes
            $table->index('status');
            $table->index('user_id');
            $table->index('created_at');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('orders');
    }
};
