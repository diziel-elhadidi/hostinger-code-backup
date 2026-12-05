<?php

namespace Database\Seeders;

use App\Models\Country;
use Illuminate\Database\Seeder;

class CountrySeeder extends Seeder
{
    public function run(): void
    {
        $rows = require database_path('data/countries.php');

        foreach ($rows as $row) {
            Country::updateOrCreate(
                ['code' => $row['code']],
                [
                    'name_ar' => $row['name_ar'],
                    'name_en' => $row['name_en'],
                    'phone_prefix' => $row['phone_prefix'] ?? null,
                    'is_active' => true,
                    'sort_order' => $row['sort_order'],
                ]
            );
        }
    }
}
