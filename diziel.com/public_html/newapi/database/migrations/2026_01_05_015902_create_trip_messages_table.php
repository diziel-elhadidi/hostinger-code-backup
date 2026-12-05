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
        Schema::create('trip_messages', function (Blueprint $table) {
            $table->id();

            // Trip relationship
            $table->foreignId('trip_id')->constrained()->cascadeOnDelete();

            // Sender relationship (user who sent the message)
            $table->foreignId('sender_id')->constrained('users')->cascadeOnDelete();

            // Message content
            $table->text('message');

            // Optional attachment
            $table->string('attachment_url')->nullable();
            $table->string('attachment_type')->nullable(); // image, file, etc.

            // Read status
            $table->boolean('is_read')->default(false);
            $table->timestamp('read_at')->nullable();

            $table->timestamps();

            // Indexes for performance
            $table->index(['trip_id', 'created_at']);
            $table->index(['trip_id', 'sender_id']);
            $table->index(['sender_id', 'created_at']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('trip_messages');
    }
};
