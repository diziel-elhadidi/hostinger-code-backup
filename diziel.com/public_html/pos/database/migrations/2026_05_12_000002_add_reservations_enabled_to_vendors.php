<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('vendors', 'reservations_enabled')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->boolean('reservations_enabled')->default(false)->after('is_store_active');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('vendors', 'reservations_enabled')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->dropColumn('reservations_enabled');
            });
        }
    }
};
