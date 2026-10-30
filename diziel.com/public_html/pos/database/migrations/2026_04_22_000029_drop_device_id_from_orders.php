<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('orders', 'device_id')) {
            return;
        }

        Schema::table('orders', function (Blueprint $table) {
            $table->dropForeign(['device_id']);
            $table->dropColumn('device_id');
        });
    }

    public function down(): void
    {
        if (Schema::hasColumn('orders', 'device_id')) {
            return;
        }

        Schema::table('orders', function (Blueprint $table) {
            $table->foreignUlid('device_id')
                ->nullable()
                ->after('branch_id')
                ->constrained('devices')
                ->nullOnDelete();
        });
    }
};
