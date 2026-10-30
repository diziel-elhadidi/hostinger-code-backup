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
        Schema::create('drivers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();

            // Emergency Contact
            $table->string('emergency_contact_name')->nullable();
            $table->string('emergency_contact_phone', 20)->nullable();

            // Status: pending, active, inactive, suspended
            $table->string('status', 20)->default('pending');
            // Availability: available, busy, offline
            $table->string('availability_status', 20)->default('offline');

            // Verification: pending, verified, rejected
            $table->string('verification_status', 20)->default('pending');
            $table->timestamp('verified_at')->nullable();
            $table->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('verification_notes')->nullable();

            // License
            $table->string('license_number', 50)->nullable();
            $table->string('license_class', 20)->nullable();
            $table->string('license_type', 20)->nullable();
            $table->date('license_issue_date')->nullable();
            $table->date('license_expiry_date')->nullable();
            $table->string('license_issuing_state', 50)->nullable();
            $table->string('license_issuing_country', 3)->default('US');

            // Stats
            $table->decimal('rating', 3, 2)->default(5.00);
            $table->unsignedInteger('total_rides')->default(0);
            $table->unsignedInteger('completed_rides')->default(0);
            $table->unsignedInteger('cancelled_rides')->default(0);
            $table->decimal('total_earnings', 12, 2)->default(0.00);

            // Location
            $table->decimal('current_lat', 10, 8)->nullable();
            $table->decimal('current_lng', 11, 8)->nullable();
            $table->string('current_address')->nullable();
            $table->timestamp('location_updated_at')->nullable();

            // Timestamps
            $table->date('joined_at')->nullable();
            $table->timestamp('last_active_at')->nullable();

            // Background Check: pending, passed, failed
            $table->string('background_check_status', 20)->nullable();
            $table->date('background_check_date')->nullable();

            // Drug Test: pending, passed, failed
            $table->string('drug_test_status', 20)->nullable();
            $table->date('drug_test_date')->nullable();

            // Insurance
            $table->string('insurance_provider', 100)->nullable();
            $table->string('insurance_policy_number', 50)->nullable();
            $table->date('insurance_expiry_date')->nullable();

            // Bank Account (encrypt sensitive fields at application level)
            $table->string('bank_name', 100)->nullable();
            $table->string('bank_account_holder')->nullable();
            $table->string('bank_account_number_encrypted')->nullable();
            $table->string('bank_routing_number', 20)->nullable();

            $table->timestamps();

            // Indexes
            $table->index('status');
            $table->index('verification_status');
            $table->index('availability_status');
            $table->index('license_number');
            $table->index(['current_lat', 'current_lng'], 'drivers_location_idx');
            $table->index(['status', 'availability_status'], 'drivers_active_available_idx');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('drivers');
    }
};
