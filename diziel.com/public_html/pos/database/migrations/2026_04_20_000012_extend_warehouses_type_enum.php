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

        // Add retail, kitchen, freezer to the existing enum while keeping original values
        DB::statement("ALTER TABLE warehouses MODIFY COLUMN type ENUM('main','retail','kitchen','freezer','damaged','transit','returns') NOT NULL DEFAULT 'main'");
    }

    public function down(): void
    {
        if (! in_array(Schema::getConnection()->getDriverName(), ['mysql', 'mariadb'], true)) {
            return;
        }

        DB::statement("ALTER TABLE warehouses MODIFY COLUMN type ENUM('main','transit','damaged','returns') NOT NULL DEFAULT 'main'");
    }
};
