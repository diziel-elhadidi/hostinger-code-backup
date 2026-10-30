<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Vendor-level default prep time (minutes)
        Schema::table('vendors', function (Blueprint $table) {
            if (! Schema::hasColumn('vendors', 'avg_prep_minutes')) {
                $table->unsignedSmallInteger('avg_prep_minutes')
                    ->default(20)
                    ->after('default_order_status')
                    ->comment('Default kitchen prep time in minutes for ETA calculation');
            }
        });

        // Branch-level override (nullable = inherit from vendor)
        Schema::table('branches', function (Blueprint $table) {
            if (! Schema::hasColumn('branches', 'avg_prep_minutes')) {
                $table->unsignedSmallInteger('avg_prep_minutes')
                    ->nullable()
                    ->after('is_active')
                    ->comment('Branch-specific prep override; null = use vendor default');
            }
        });
    }

    public function down(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            $table->dropColumn('avg_prep_minutes');
        });

        Schema::table('branches', function (Blueprint $table) {
            $table->dropColumn('avg_prep_minutes');
        });
    }
};
