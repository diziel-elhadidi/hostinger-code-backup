<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('platform_finance_categories', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->enum('type', ['revenue', 'expense']);
            $table->string('name');
            $table->string('slug');
            $table->string('description')->nullable();
            $table->string('color', 20)->nullable();
            $table->boolean('is_system')->default(false);
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();

            $table->unique(['type', 'slug']);
            $table->index(['type', 'is_active']);
        });

        Schema::create('platform_finance_entries', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->enum('type', ['revenue', 'expense']);
            $table->foreignUlid('category_id')->constrained('platform_finance_categories')->restrictOnDelete();
            $table->decimal('amount', 12, 2);
            $table->char('currency', 3)->default('USD');
            $table->string('title');
            $table->text('description')->nullable();
            $table->date('entry_date');
            $table->enum('status', ['confirmed', 'pending', 'void'])->default('confirmed');
            $table->foreignUlid('vendor_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignUlid('billing_payment_id')->nullable()->constrained('billing_payments')->nullOnDelete();
            $table->string('reference')->nullable();
            $table->enum('payment_method', ['cash', 'card', 'bank_transfer', 'online', 'stripe', 'other'])->nullable();
            $table->enum('recurring', ['none', 'monthly', 'yearly'])->default('none');
            $table->text('notes')->nullable();
            $table->json('metadata')->nullable();
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique('billing_payment_id');
            $table->index(['type', 'entry_date']);
            $table->index(['type', 'status']);
            $table->index(['category_id', 'entry_date']);
            $table->index('vendor_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('platform_finance_entries');
        Schema::dropIfExists('platform_finance_categories');
    }
};
