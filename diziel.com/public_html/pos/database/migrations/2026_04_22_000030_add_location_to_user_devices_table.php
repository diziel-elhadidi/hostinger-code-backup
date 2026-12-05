<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_devices', function (Blueprint $table) {
            if (! Schema::hasColumn('user_devices', 'city')) {
                $table->string('city', 120)->nullable()->after('ip_address');
            }
            if (! Schema::hasColumn('user_devices', 'country')) {
                $table->string('country', 120)->nullable()->after('city');
            }
        });
    }

    public function down(): void
    {
        Schema::table('user_devices', function (Blueprint $table) {
            if (Schema::hasColumn('user_devices', 'country')) {
                $table->dropColumn('country');
            }
            if (Schema::hasColumn('user_devices', 'city')) {
                $table->dropColumn('city');
            }
        });
    }
};
