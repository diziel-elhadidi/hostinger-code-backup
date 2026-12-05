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
        Schema::create('transactions', function (Blueprint $table) {
            $table->id();
            $table->string('transaction_number')->unique();

            // Relationships
            // Note: trip_id links transaction to a trip (a trip can have multiple transactions: payment, refund, etc.)
            // Foreign key constraint will be added in a later migration after trips table is created
            $table->unsignedBigInteger('trip_id')->nullable();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('driver_id')->nullable()->constrained()->nullOnDelete();

            // Transaction type and status
            // Type: payment, refund, withdrawal, deposit, commission
            // Status: pending, processing, completed, failed, cancelled, refunded
            $table->string('type');
            $table->string('status')->default('pending');

            // Amount fields
            // amount: original transaction amount (before discount)
            // final_amount: amount after discount (amount - discount_amount)
            // Note: For trip payments, amount should match trips.base_price, final_amount should match trips.final_price
            $table->decimal('amount', 10, 2);
            $table->string('currency', 3)->default('USD');
            $table->decimal('platform_fee', 5, 2)->default(0); // percentage or fixed amount
            $table->decimal('platform_fee_amount', 10, 2)->default(0); // calculated fee amount
            $table->decimal('driver_earnings', 10, 2)->default(0); // amount driver receives after platform fee

            // Coupon and discount (source of truth for trip discounts)
            $table->foreignId('coupon_id')->nullable()->constrained()->nullOnDelete();
            $table->decimal('discount_amount', 10, 2)->default(0);
            $table->decimal('final_amount', 10, 2); // amount after discount
            $table->string('payment_method')->nullable(); // credit_card, debit_card, wallet, bank_transfer, cash
            $table->string('payment_gateway')->nullable(); // e.g., 'stripe', 'paypal'
            $table->string('payment_gateway_transaction_id')->nullable();
            $table->json('payment_gateway_response')->nullable(); // full gateway response for audit

            // Additional information
            $table->text('description')->nullable();
            $table->json('metadata')->nullable(); // additional flexible data

            // Lifecycle timestamps
            $table->timestamp('processed_at')->nullable();
            $table->timestamp('failed_at')->nullable();
            $table->text('failure_reason')->nullable();

            $table->timestamps();

            // Composite indexes for common query patterns
            // These cover queries filtering by user/driver with status and type
            $table->index(['user_id', 'status', 'type'], 'transactions_user_status_type_index');
            $table->index(['driver_id', 'status'], 'transactions_driver_status_index');
            $table->index(['status', 'created_at'], 'transactions_status_created_at_index');
            $table->index(['trip_id', 'type'], 'transactions_trip_type_index'); // Find all transactions for a trip

            // Individual indexes for foreign keys and unique lookups
            $table->index('trip_id'); // Index for trip_id (foreign key will be added later)
            $table->index('payment_gateway_transaction_id'); // Lookup by gateway transaction ID
        });

        // Add foreign key constraint after trips table is created
        // This will be done in a separate migration that runs after trips table
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('transactions');
    }
};
