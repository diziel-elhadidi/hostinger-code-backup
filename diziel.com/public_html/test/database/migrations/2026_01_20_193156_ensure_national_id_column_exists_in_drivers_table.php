<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // Check if national_id column exists, if not, add it
        if (! Schema::hasColumn('drivers', 'national_id')) {
            // Use raw SQL to add the column safely
            DB::statement('ALTER TABLE drivers ADD COLUMN national_id VARCHAR(20) NULL');
            
            // Add unique index
            try {
                DB::statement('ALTER TABLE drivers ADD UNIQUE INDEX drivers_national_id_unique (national_id)');
            } catch (\Exception $e) {
                // Unique constraint might already exist, try without unique first then add
                try {
                    DB::statement('CREATE UNIQUE INDEX drivers_national_id_unique ON drivers (national_id)');
                } catch (\Exception $e2) {
                    // Index might already exist, ignore
                }
            }
            
            // Add regular index as well
            try {
                DB::statement('CREATE INDEX drivers_national_id_index ON drivers (national_id)');
            } catch (\Exception $e) {
                // Index might already exist, ignore
            }
        } else {
            // Column exists, ensure unique constraint exists
            try {
                $indexes = DB::select("SHOW INDEXES FROM drivers WHERE Column_name = 'national_id' AND Key_name != 'PRIMARY'");
                $hasUniqueIndex = collect($indexes)->contains(function ($index) {
                    return $index->Non_unique == 0;
                });
                
                if (! $hasUniqueIndex) {
                    DB::statement('ALTER TABLE drivers ADD UNIQUE INDEX drivers_national_id_unique (national_id)');
                }
            } catch (\Exception $e) {
                // Index might already exist with a different name, ignore
            }
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Don't drop the column in down() as it might be needed
        // This migration is meant to fix a missing column issue
    }
};
