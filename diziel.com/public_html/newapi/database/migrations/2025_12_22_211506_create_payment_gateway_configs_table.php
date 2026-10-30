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
        Schema::create('payment_gateway_configs', function (Blueprint $table) {
            $table->id();
            $table->string('gateway_name'); // e.g., 'stripe', 'paypal'
            $table->boolean('is_active')->default(true);
            $table->boolean('is_default')->default(false);
            $table->json('config'); // API keys, secrets, etc.
            $table->string('webhook_secret')->nullable();
            $table->json('supported_currencies')->nullable();
            $table->json('supported_payment_methods')->nullable();
            $table->timestamps();

            // Indexes
            $table->index(['gateway_name', 'is_active']);
            $table->index('is_default');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('payment_gateway_configs');
    }
};
