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
        Schema::create('wallet_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('wallet_id')->constrained('driver_wallets')->cascadeOnDelete();
            $table->foreignId('transaction_id')->nullable()->constrained()->nullOnDelete();
            $table->string('type'); // credit, debit
            $table->decimal('amount', 10, 2);
            $table->decimal('balance_before', 10, 2);
            $table->decimal('balance_after', 10, 2);
            $table->text('description')->nullable();
            $table->string('reference_type')->nullable(); // e.g., 'Trip', 'Withdrawal'
            $table->unsignedBigInteger('reference_id')->nullable(); // ID of related entity
            $table->string('status')->default('pending'); // pending, completed, failed, cancelled
            $table->timestamps();

            // Composite indexes for common query patterns
            $table->index(['wallet_id', 'type', 'status'], 'wallet_transactions_wallet_type_status_index');
            $table->index(['wallet_id', 'created_at'], 'wallet_transactions_wallet_created_at_index');

            // Indexes
            $table->index('wallet_id');
            $table->index('transaction_id');
            $table->index('type');
            $table->index('status');
            $table->index('created_at');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('wallet_transactions');
    }
};
