<?php

namespace Database\Seeders;

// use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

use Database\Seeders\SettingsSeeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        $this->call([
            VehicleTypeSeeder::class,
            WeightUnitSeeder::class,
            CountrySeeder::class,
            GovernorateSeeder::class,
            UserSeeder::class,
            DriverSeeder::class,
            VehicleSeeder::class,
            DriverDocumentSeeder::class,
            DriverWalletSeeder::class,
            CouponSeeder::class,
            AdSeeder::class,
            ProductSeeder::class,
            TripSeeder::class,
            TripOfferSeeder::class,
            TripRatingSeeder::class,
            TransactionSeeder::class,
            WalletTransactionSeeder::class,
            UserCouponUsageSeeder::class,
            PaymentGatewayConfigSeeder::class,
            ComplaintSeeder::class,
            SettingsSeeder::class,
            PermissionSeeder::class,
            RoleSeeder::class,
        ]);
    }
}
