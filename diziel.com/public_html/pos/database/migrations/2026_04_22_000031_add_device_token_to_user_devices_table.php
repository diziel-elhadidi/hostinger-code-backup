<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_devices', function (Blueprint $table) {
            if (! Schema::hasColumn('user_devices', 'device_token')) {
                $table->string('device_token', 120)->nullable()->after('device_fingerprint');
                $table->index('device_token', 'user_devices_device_token_index');
            }
        });
    }

    public function down(): void
    {
        Schema::table('user_devices', function (Blueprint $table) {
            if (Schema::hasColumn('user_devices', 'device_token')) {
                $table->dropIndex('user_devices_device_token_index');
                $table->dropColumn('device_token');
            }
        });
    }
};
