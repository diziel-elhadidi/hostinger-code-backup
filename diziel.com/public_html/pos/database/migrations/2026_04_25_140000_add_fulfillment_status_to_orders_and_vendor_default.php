<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            if (! Schema::hasColumn('vendors', 'default_order_status')) {
                $table->string('default_order_status', 32)->default('preparing');
            }
        });

        Schema::table('orders', function (Blueprint $table) {
            if (! Schema::hasColumn('orders', 'fulfillment_status')) {
                $table->string('fulfillment_status', 32)->default('preparing')->after('status');
            }
        });

        // Backfill fulfillment from payment status (existing column remains payment lifecycle).
        if (Schema::hasColumn('orders', 'fulfillment_status')) {
            DB::table('orders')->whereIn('status', ['paid', 'partially_refunded'])->update(['fulfillment_status' => 'completed']);
            DB::table('orders')->whereIn('status', ['refunded', 'void', 'cancelled'])->update(['fulfillment_status' => 'cancelled']);
        }
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (Schema::hasColumn('orders', 'fulfillment_status')) {
                $table->dropColumn('fulfillment_status');
            }
        });

        Schema::table('vendors', function (Blueprint $table) {
            if (Schema::hasColumn('vendors', 'default_order_status')) {
                $table->dropColumn('default_order_status');
            }
        });
    }
};
