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
        Schema::create('complaints', function (Blueprint $table) {
            $table->id();

            // User relationship - who created the complaint
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();

            // Polymorphic relationship - can be about Trip, Driver, User, or null (general)
            $table->string('complaintable_type')->nullable();
            $table->unsignedBigInteger('complaintable_id')->nullable();

            // Complaint details
            $table->string('subject');
            $table->text('description');

            // Status
            $table->string('status', 20)->default('pending');

            // Resolution fields
            $table->timestamp('resolved_at')->nullable();
            $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('resolution_notes')->nullable();

            $table->timestamps();

            // Indexes
            $table->index('user_id');
            $table->index(['complaintable_type', 'complaintable_id']);
            $table->index('status');
            $table->index('created_at');
            $table->index('resolved_by');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('complaints');
    }
};
