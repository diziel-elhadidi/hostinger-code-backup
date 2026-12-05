<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            if (! Schema::hasColumn('vendors', 'reservation_slot_interval')) {
                $table->unsignedSmallInteger('reservation_slot_interval')->default(30);
            }
            if (! Schema::hasColumn('vendors', 'reservation_preparation_buffer')) {
                $table->unsignedSmallInteger('reservation_preparation_buffer')->default(0);
            }
            if (! Schema::hasColumn('vendors', 'reservation_lead_time_hours')) {
                $table->unsignedSmallInteger('reservation_lead_time_hours')->default(1);
            }
            if (! Schema::hasColumn('vendors', 'reservation_max_future_days')) {
                $table->unsignedSmallInteger('reservation_max_future_days')->default(90);
            }
            if (! Schema::hasColumn('vendors', 'reservation_auto_confirm')) {
                $table->boolean('reservation_auto_confirm')->default(false);
            }
            if (! Schema::hasColumn('vendors', 'reservation_allow_cancellation')) {
                $table->boolean('reservation_allow_cancellation')->default(true);
            }
            if (! Schema::hasColumn('vendors', 'reservation_require_phone')) {
                $table->boolean('reservation_require_phone')->default(true);
            }
            if (! Schema::hasColumn('vendors', 'reservation_require_email')) {
                $table->boolean('reservation_require_email')->default(false);
            }
        });
    }

    public function down(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            $table->dropColumn([
                'reservation_slot_interval',
                'reservation_preparation_buffer',
                'reservation_lead_time_hours',
                'reservation_max_future_days',
                'reservation_auto_confirm',
                'reservation_allow_cancellation',
                'reservation_require_phone',
                'reservation_require_email',
            ]);
        });
    }
};
