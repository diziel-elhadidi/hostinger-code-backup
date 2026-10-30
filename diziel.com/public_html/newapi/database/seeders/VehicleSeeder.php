<?php

namespace Database\Seeders;

use App\Models\Driver;
use App\Models\Vehicle;
use Illuminate\Database\Seeder;

class VehicleSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $drivers = Driver::all();

        foreach ($drivers as $driver) {
            // Create primary verified vehicle for each driver
            Vehicle::factory()
                ->primary()
                ->active()
                ->verified()
                ->create([
                    'driver_id' => $driver->id,
                ]);

            // Create additional vehicles for some drivers
            if (fake()->boolean(30)) {
                Vehicle::factory()
                    ->count(fake()->numberBetween(1, 2))
                    ->create([
                        'driver_id' => $driver->id,
                    ]);
            }
        }
    }
}
