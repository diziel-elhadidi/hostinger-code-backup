<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! in_array(Schema::getConnection()->getDriverName(), ['mysql', 'mariadb'], true)) {
            return;
        }

        DB::statement("ALTER TABLE stock_movements MODIFY COLUMN `type` ENUM(
            'sale','return','purchase','adjustment',
            'transfer_in','transfer_out',
            'adjustment_in','adjustment_out','stock_count','damaged',
            'stock_count_gain','stock_count_loss'
        ) NOT NULL");
    }

    public function down(): void
    {
        if (! in_array(Schema::getConnection()->getDriverName(), ['mysql', 'mariadb'], true)) {
            return;
        }

        DB::statement("ALTER TABLE stock_movements MODIFY COLUMN `type` ENUM(
            'sale','return','purchase','adjustment',
            'transfer_in','transfer_out',
            'adjustment_in','adjustment_out','stock_count','damaged'
        ) NOT NULL");
    }
};
