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
        Schema::create('trip_photos', function (Blueprint $table) {
            $table->id();
            $table->foreignId('trip_id')->constrained('trips')->cascadeOnDelete();
            
            // Photo type: policy_before (before loading), policy_after (after signature), additional_1 to additional_6
            $table->string('photo_type', 50);
            
            // Photo path stored in storage
            $table->string('photo_path');
            
            // Optional description
            $table->text('description')->nullable();
            
            // Timestamp when photo was taken/uploaded
            $table->timestamp('uploaded_at')->useCurrent();
            
            $table->timestamps();
            
            // Indexes
            $table->index(['trip_id', 'photo_type']);
            $table->index('trip_id');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('trip_photos');
    }
};
