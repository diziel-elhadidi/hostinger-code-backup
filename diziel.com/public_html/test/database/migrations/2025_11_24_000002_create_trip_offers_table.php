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
        Schema::create('trip_offers', function (Blueprint $table) {
            $table->id();

            // Relationships
            $table->foreignId('trip_id')->constrained()->cascadeOnDelete();
            $table->foreignId('driver_id')->constrained('drivers')->cascadeOnDelete();
            $table->foreignId('vehicle_id')->constrained('vehicles')->cascadeOnDelete();

            // Offer details
            $table->decimal('offered_price', 10, 2);
            $table->text('notes')->nullable();
            $table->string('status', 20)->default('pending');

            // Expiration timestamp
            $table->timestamp('expires_at')->nullable()->index();

            // Timestamps
            $table->timestamp('accepted_at')->nullable();
            $table->timestamp('rejected_at')->nullable();

            $table->timestamps();

            // Indexes
            $table->index('trip_id');
            $table->index('driver_id');
            $table->index(['trip_id', 'status']);
            $table->index(['driver_id', 'status']);
            $table->index(['trip_id', 'driver_id', 'status'], 'trip_offers_trip_driver_status_index');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('trip_offers');
    }
};
