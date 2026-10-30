<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            if (! Schema::hasColumn('order_items', 'unit_cost')) {
                $table->decimal('unit_cost', 12, 4)->default(0)->after('unit_price');
            }

            if (! Schema::hasColumn('order_items', 'cost_of_goods_sold')) {
                $table->decimal('cost_of_goods_sold', 14, 4)->default(0)->after('total');
            }
        });
    }

    public function down(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            if (Schema::hasColumn('order_items', 'cost_of_goods_sold')) {
                $table->dropColumn('cost_of_goods_sold');
            }

            if (Schema::hasColumn('order_items', 'unit_cost')) {
                $table->dropColumn('unit_cost');
            }
        });
    }
};
