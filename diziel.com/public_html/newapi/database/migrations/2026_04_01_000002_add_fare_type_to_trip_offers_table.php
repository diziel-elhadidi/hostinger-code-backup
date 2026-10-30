<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('trip_offers', function (Blueprint $table) {
            $table->string('fare_type', 20)->default('one_way');
        });
    }

    public function down(): void
    {
        Schema::table('trip_offers', function (Blueprint $table) {
            $table->dropColumn('fare_type');
        });
    }
};
