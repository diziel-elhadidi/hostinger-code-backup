<?php

namespace Database\Seeders;

use App\Models\Driver;
use App\Models\DriverWallet;
use Illuminate\Database\Seeder;

class DriverWalletSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Create wallets for all existing drivers
        $drivers = Driver::all();

        foreach ($drivers as $driver) {
            DriverWallet::firstOrCreate(
                ['driver_id' => $driver->id],
                [
                    'balance' => 0,
                    'pending_balance' => 0,
                    'total_earnings' => 0,
                    'total_withdrawn' => 0,
                    'currency' => 'USD',
                    'is_active' => true,
                ]
            );
        }

        // Create some wallets with balances for testing
        DriverWallet::factory(5)
            ->active()
            ->withBalance(500)
            ->create();
    }
}
