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
    Schema::create('trips', function (Blueprint $table) {
        $table->id();
        $table->string('trip_title')->nullable();

        // User relationship
        $table->foreignId('user_id')->constrained()->cascadeOnDelete();

        // Status
        $table->string('status', 20)->default('pending');

        // Location fields
        $table->string('pickup_address');
            $table->decimal('pickup_lat', 10, 8)->nullable();
            $table->decimal('pickup_lng', 11, 8)->nullable();
        $table->string('destination_address');
            $table->decimal('destination_lat', 10, 8)->nullable();
            $table->decimal('destination_lng', 11, 8)->nullable();

            // Pickup and destination Dates
            $table->timestamp('pickup_date')->nullable();
            $table->timestamp('destination_date')->nullable();

        // Trip details
        $table->foreignId('vehicle_type_id')->nullable()->constrained('vehicle_types')->nullOnDelete();
        $table->decimal('base_price', 10, 2);
        $table->timestamp('scheduled_at')->nullable();
        $table->text('description')->nullable();
        $table->text('notes')->nullable();
            $table->text('weight')->nullable();
            $table->text('material')->nullable();

        // Accepted driver and vehicle
        $table->foreignId('accepted_driver_id')->nullable()->constrained('drivers')->nullOnDelete();
        $table->foreignId('accepted_vehicle_id')->nullable()->constrained('vehicles')->nullOnDelete();

        // Lifecycle timestamps
        $table->timestamp('accepted_at')->nullable();
        $table->timestamp('started_at')->nullable();
        $table->timestamp('completed_at')->nullable();
        $table->timestamp('cancelled_at')->nullable();
        $table->foreignId('cancelled_by')->nullable()->constrained('users')->nullOnDelete();
        $table->text('cancellation_reason')->nullable();

        // Payment fields - reference transactions table as source of truth
        $table->decimal('final_price', 10, 2)->nullable();
        $table->string('payment_status')->default('unpaid');

        $table->timestamps();

        // Composite indexes (leftmost column is auto-indexed)
        $table->index(['user_id', 'status']);
        $table->index(['status', 'vehicle_type_id']);
        $table->index(['status', 'scheduled_at']);
        
        // Additional foreign key indexes
        $table->index('accepted_driver_id');
        $table->index('accepted_vehicle_id');
        $table->index('cancelled_by'); // ← ADDED
        
        // Query optimization indexes
        $table->index('completed_at');
        $table->index('cancelled_at');
    });
}

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('trips');
    }
};
