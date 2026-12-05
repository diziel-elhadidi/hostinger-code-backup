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
            // Metric - أساسية
            ['code' => 'ton', 'name_ar' => 'طن', 'name_en' => 'Ton', 'symbol' => 'طن', 'sort_order' => 1],
            ['code' => 'kg', 'name_ar' => 'كيلوغرام', 'name_en' => 'Kilogram', 'symbol' => 'كغ', 'sort_order' => 2],
            ['code' => 'g', 'name_ar' => 'غرام', 'name_en' => 'Gram', 'symbol' => 'غ', 'sort_order' => 3],
            ['code' => 'mg', 'name_ar' => 'مليغرام', 'name_en' => 'Milligram', 'symbol' => 'ملغ', 'sort_order' => 4],
            // Quintal - قنطار
            ['code' => 'q', 'name_ar' => 'قنطار', 'name_en' => 'Quintal', 'symbol' => 'ق', 'sort_order' => 5],
            // Imperial/US
            ['code' => 'lb', 'name_ar' => 'رطل', 'name_en' => 'Pound', 'symbol' => 'lb', 'sort_order' => 6],
            ['code' => 'oz', 'name_ar' => 'أونصة', 'name_en' => 'Ounce', 'symbol' => 'oz', 'sort_order' => 7],
            ['code' => 'short_ton', 'name_ar' => 'طن قصير (أمريكي)', 'name_en' => 'Short Ton (US)', 'symbol' => 'ش.طن', 'sort_order' => 8],
            ['code' => 'long_ton', 'name_ar' => 'طن طويل (بريطاني)', 'name_en' => 'Long Ton (UK)', 'symbol' => 'ط.طويل', 'sort_order' => 9],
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
