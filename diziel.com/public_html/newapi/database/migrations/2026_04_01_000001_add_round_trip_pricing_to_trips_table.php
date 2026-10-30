<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->string('route_mode', 20)->default('one_way');
            $table->decimal('round_trip_price', 12, 2)->nullable();
            $table->string('selected_fare_type', 20)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->dropColumn(['route_mode', 'round_trip_price', 'selected_fare_type']);
        });
    }
};
