<?php

namespace Database\Seeders;

use App\Models\WeightUnit;
use Illuminate\Database\Seeder;

class WeightUnitSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $units = [
            ['code' => 'ton', 'name_ar' => 'طن', 'name_en' => 'Ton', 'symbol' => 'طن', 'sort_order' => 1],
            ['code' => 'kg', 'name_ar' => 'كيلوغرام', 'name_en' => 'Kilogram', 'symbol' => 'كغ', 'sort_order' => 2],
            ['code' => 'lb', 'name_ar' => 'رطل', 'name_en' => 'Pound', 'symbol' => 'lb', 'sort_order' => 3],
        ];

        foreach ($units as $unit) {
            WeightUnit::firstOrCreate(
                ['code' => $unit['code']],
                [
                    'name_ar' => $unit['name_ar'],
                    'name_en' => $unit['name_en'],
                    'symbol' => $unit['symbol'],
                    'sort_order' => $unit['sort_order'],
                    'is_active' => true,
                ]
            );
        }
    }
}
