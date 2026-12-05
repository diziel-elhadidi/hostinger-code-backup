<?php

namespace Database\Seeders;

use App\Models\VehicleType;
use Illuminate\Database\Seeder;

class VehicleTypeSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $vehicleTypes = [
            ['name' => 'Sedan', 'name_ar' => 'سيارات سيدان', 'order' => 1],
            ['name' => 'SUV', 'name_ar' => 'سيارات الدفع الرباعي', 'order' => 2],
            ['name' => 'Truck', 'name_ar' => 'شاحنة', 'order' => 3],
            ['name' => 'Van', 'name_ar' => 'فان', 'order' => 4],
            ['name' => 'Motorcycle', 'name_ar' => 'دراجة نارية', 'order' => 5],
            ['name' => 'Coupe', 'name_ar' => 'كوبيه', 'order' => 6],
            ['name' => 'Hatchback', 'name_ar' => 'هاتشباك', 'order' => 7],
            ['name' => 'Convertible', 'name_ar' => 'كابريوليه', 'order' => 8],
        ];

        foreach ($vehicleTypes as $type) {
            VehicleType::firstOrCreate(
                ['name' => $type['name']],
                [
                    'name_ar' => $type['name_ar'],
                    'status' => 'active',
                    'order' => $type['order'],
                ]
            );
        }
    }
}
