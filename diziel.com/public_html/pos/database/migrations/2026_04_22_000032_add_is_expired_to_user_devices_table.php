<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_devices', function (Blueprint $table) {
            if (! Schema::hasColumn('user_devices', 'is_expired')) {
                $table->boolean('is_expired')->default(false)->after('is_blocked');
                $table->index('is_expired', 'user_devices_is_expired_index');
            }
        });
    }

    public function down(): void
    {
        Schema::table('user_devices', function (Blueprint $table) {
            if (Schema::hasColumn('user_devices', 'is_expired')) {
                $table->dropIndex('user_devices_is_expired_index');
                $table->dropColumn('is_expired');
            }
        });
    }
};
