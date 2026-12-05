<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AddNationalIdColumn extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'db:add-national-id-column';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Add national_id column to drivers table if it does not exist';

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        $this->info('Checking for national_id column in drivers table...');

        $database = DB::connection()->getDatabaseName();
        $this->info("Connected to database: {$database}");

        if (Schema::hasColumn('drivers', 'national_id')) {
            $this->info('✓ Column national_id already exists in drivers table.');
            
            // Check if unique index exists
            try {
                $indexes = DB::select("SHOW INDEXES FROM drivers WHERE Column_name = 'national_id' AND Key_name != 'PRIMARY'");
                $hasUniqueIndex = collect($indexes)->contains(function ($index) {
                    return $index->Non_unique == 0;
                });
                
                if ($hasUniqueIndex) {
                    $this->info('✓ Unique index on national_id already exists.');
                } else {
                    $this->warn('⚠ Unique index on national_id does not exist. Adding...');
                    try {
                        DB::statement('ALTER TABLE drivers ADD UNIQUE INDEX drivers_national_id_unique (national_id)');
                        $this->info('✓ Unique index added successfully.');
                    } catch (\Exception $e) {
                        $this->error('Failed to add unique index: '.$e->getMessage());
                    }
                }
            } catch (\Exception $e) {
                $this->warn('Could not check indexes: '.$e->getMessage());
            }
            
            return self::SUCCESS;
        }

        $this->warn('Column national_id does not exist. Adding it now...');

        try {
            // Determine the position for the column
            $afterColumn = 'license_type';
            if (Schema::hasColumn('drivers', 'license_degree')) {
                $afterColumn = 'license_degree';
            }

            // Add the column using raw SQL for better control
            DB::statement("ALTER TABLE drivers ADD COLUMN national_id VARCHAR(20) NULL AFTER {$afterColumn}");
            $this->info('✓ Column national_id added successfully.');

            // Add unique index
            try {
                DB::statement('ALTER TABLE drivers ADD UNIQUE INDEX drivers_national_id_unique (national_id)');
                $this->info('✓ Unique index added successfully.');
            } catch (\Exception $e) {
                $this->warn('Warning: Could not add unique index: '.$e->getMessage());
            }

            // Add regular index
            try {
                DB::statement('CREATE INDEX drivers_national_id_index ON drivers (national_id)');
                $this->info('✓ Regular index added successfully.');
            } catch (\Exception $e) {
                $this->warn('Warning: Could not add regular index: '.$e->getMessage());
            }

            $this->info('✓ Successfully added national_id column to drivers table.');
            return self::SUCCESS;
        } catch (\Exception $e) {
            $this->error('Failed to add column: '.$e->getMessage());
            return self::FAILURE;
        }
    }
}
