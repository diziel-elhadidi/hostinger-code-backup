<?php

namespace Database\Seeders;

use App\Models\Setting;
use Illuminate\Database\Seeder;

class SettingsSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Platform fee percentage (default: 15%)
        Setting::updateOrCreate(
            ['key' => 'platform_fee_percentage'],
            [
                'value' => (string) config('payment.platform_fee_percentage', 15),
                'type' => 'number',
                'description' => 'Platform commission percentage (e.g., 15 for 15%)',
            ]
        );

        // Max driver debt limit (default: 0 = unlimited)
        Setting::updateOrCreate(
            ['key' => 'max_driver_debt_limit'],
            [
                'value' => '0',
                'type' => 'number',
                'description' => 'Maximum allowed debt limit for drivers (in currency). If driver debt exceeds this limit, they cannot accept new trips. Set to 0 to disable limit.',
            ]
        );
    }
}
