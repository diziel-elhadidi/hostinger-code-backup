<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('inventory_balances', function (Blueprint $table) {
            if (! Schema::hasColumn('inventory_balances', 'average_cost')) {
                $table->decimal('average_cost', 12, 4)->default(0)->after('reserved_qty');
            }
        });
    }

    public function down(): void
    {
        Schema::table('inventory_balances', function (Blueprint $table) {
            if (Schema::hasColumn('inventory_balances', 'average_cost')) {
                $table->dropColumn('average_cost');
            }
        });
    }
};
