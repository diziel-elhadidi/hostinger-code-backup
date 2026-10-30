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
        Schema::table('trip_photos', function (Blueprint $table) {
            $table->foreignId('segment_id')->nullable()->after('trip_id')->constrained('trip_segments')->cascadeOnDelete();
            $table->index(['trip_id', 'segment_id', 'photo_type']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('trip_photos', function (Blueprint $table) {
            $table->dropForeign(['segment_id']);
            $table->dropIndex(['trip_id', 'segment_id', 'photo_type']);
        });
    }
};
