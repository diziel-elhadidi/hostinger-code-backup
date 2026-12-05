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
        Schema::create('trip_ratings', function (Blueprint $table) {
            $table->id();
            
            // Trip relationship
            $table->foreignId('trip_id')->constrained()->cascadeOnDelete();
            
            // Who is giving the rating
            $table->foreignId('rated_by_user_id')->constrained('users')->cascadeOnDelete();
            
            // Who is being rated (either driver or user, but not both)
            $table->foreignId('rated_driver_id')->nullable()->constrained('drivers')->nullOnDelete();
            $table->foreignId('rated_user_id')->nullable()->constrained('users')->nullOnDelete();
            
            // Overall rating (required)
            $table->decimal('overall_rating', 3, 2); // 1.00 to 5.00
            
            // Aspect ratings (optional)
            $table->decimal('punctuality_rating', 3, 2)->nullable();
            $table->decimal('service_rating', 3, 2)->nullable();
            $table->decimal('cleanliness_rating', 3, 2)->nullable();
            $table->decimal('communication_rating', 3, 2)->nullable();
            $table->decimal('safety_rating', 3, 2)->nullable();
            $table->decimal('courtesy_rating', 3, 2)->nullable();
            
            // Review text (optional)
            $table->text('review_text')->nullable();
            
            $table->timestamps();
            
            // Indexes
            $table->index('trip_id');
            $table->index('rated_by_user_id');
            $table->index('rated_driver_id');
            $table->index('rated_user_id');
            
            // Unique constraint: one rating per user per trip
            $table->unique(['trip_id', 'rated_by_user_id']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('trip_ratings');
    }
};
