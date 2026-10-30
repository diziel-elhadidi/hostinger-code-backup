<?php

namespace Database\Seeders;

use App\Enums\Driver\AvailabilityStatus;
use App\Enums\Driver\Status;
use App\Models\Driver;
use Illuminate\Database\Seeder;


class DriverSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Create drivers with verified status (ready to work)
        Driver::factory(5)->verified()->create();

        // Create pending drivers
        Driver::factory(3)->create([
            'status' => Status::Pending->value,
            'availability_status' => AvailabilityStatus::Offline->value,
        ]);

        // Create rejected drivers
        Driver::factory(1)->create([
            'status' => Status::Rejected->value,
            'availability_status' => AvailabilityStatus::Offline->value,
        ]);

        // Create suspended drivers (previously inactive)
        Driver::factory(2)->create([
            'status' => Status::Suspended->value,
            'availability_status' => AvailabilityStatus::Offline->value,
        ]);
    }
}
