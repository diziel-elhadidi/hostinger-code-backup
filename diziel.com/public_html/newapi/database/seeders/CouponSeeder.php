<?php

namespace Database\Seeders;

use App\Enums\Coupon\ApplicableTo;
use App\Enums\Coupon\Type;
use App\Models\Coupon;
use App\Models\User;
use App\Models\VehicleType;
use Illuminate\Database\Seeder;

class CouponSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $superAdmin = User::where('email', 'superadmin@example.com')->first();

        // Create some sample coupons
        $coupons = [
            [
                'code' => 'WELCOME10',
                'type' => Type::Percentage,
                'value' => 10,
                'min_order_amount' => 20,
                'max_discount' => 50,
                'usage_limit' => 100,
                'user_limit' => 1,
                'valid_from' => now()->subDays(7),
                'valid_until' => now()->addMonths(6),
                'is_active' => true,
                'applicable_to' => ApplicableTo::All,
                'vehicle_types' => null,
                'description' => 'Welcome discount - 10% off on your first trip',
                'created_by' => $superAdmin?->id,
            ],
            [
                'code' => 'SAVE20',
                'type' => Type::FixedAmount,
                'value' => 20,
                'min_order_amount' => 50,
                'usage_limit' => 200,
                'user_limit' => 3,
                'valid_from' => now()->subDays(7),
                'valid_until' => now()->addMonths(3),
                'is_active' => true,
                'applicable_to' => ApplicableTo::All,
                'vehicle_types' => null,
                'description' => 'Save $20 on orders over $50',
                'created_by' => $superAdmin?->id,
            ],
            [
                'code' => 'SEDAN15',
                'type' => Type::Percentage,
                'value' => 15,
                'min_order_amount' => 30,
                'max_discount' => 75,
                'usage_limit' => 150,
                'user_limit' => 2,
                'valid_from' => now()->subDays(7),
                'valid_until' => now()->addMonths(4),
                'is_active' => true,
                'applicable_to' => ApplicableTo::SpecificVehicleTypes,
                'vehicle_types' => VehicleType::where('name', 'Sedan')->pluck('id')->toArray(),
                'description' => '15% off on Sedan trips',
                'created_by' => $superAdmin?->id,
            ],
        ];

        foreach ($coupons as $coupon) {
            Coupon::firstOrCreate(
                ['code' => $coupon['code']],
                $coupon
            );
        }

        // Create additional random coupons using factory
        Coupon::factory(5)->active()->create([
            'created_by' => $superAdmin?->id,
        ]);
    }
}
