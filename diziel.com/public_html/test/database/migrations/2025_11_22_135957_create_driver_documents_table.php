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
        Schema::create('driver_documents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('driver_id')->constrained()->cascadeOnDelete();

            // Type: drivers_license, vehicle_registration, insurance_certificate, etc.
            $table->string('type', 30);
            // Category: identity, license, vehicle, insurance, financial, legal, medical, photo, other
            $table->string('category', 20);

            // File info
            $table->string('name');
            $table->string('path');
            $table->string('disk', 20)->default('local');
            $table->string('original_name');
            $table->unsignedInteger('size');
            $table->string('mime_type', 100);

            // Document details
            $table->string('document_number', 100)->nullable();
            $table->date('issue_date')->nullable();
            $table->date('expiry_date')->nullable();
            $table->string('issuing_authority', 100)->nullable();

            // Verification: pending, under_review, verified, rejected, expired
            $table->string('verification_status', 20)->default('pending');
            $table->timestamp('verified_at')->nullable();
            $table->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('rejection_reason')->nullable();

            $table->boolean('is_required')->default(false);
            $table->boolean('is_sensitive')->default(false);

            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->softDeletes();

            // Indexes
            $table->index('type');
            $table->index('verification_status');
            $table->index('expiry_date');
            $table->index(['driver_id', 'type']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('driver_documents');
    }
};
