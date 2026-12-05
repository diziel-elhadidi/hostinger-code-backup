<?php

namespace Database\Seeders;

use App\Models\Transaction;
use App\Models\UserCouponUsage;
use Illuminate\Database\Seeder;

class UserCouponUsageSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Create usages for transactions that have coupons
        $transactions = Transaction::whereNotNull('coupon_id')
            ->whereNotNull('discount_amount')
            ->where('discount_amount', '>', 0)
            ->get();

        foreach ($transactions as $transaction) {
            UserCouponUsage::firstOrCreate(
                [
                    'transaction_id' => $transaction->id,
                ],
                [
                    'user_id' => $transaction->user_id,
                    'coupon_id' => $transaction->coupon_id,
                    'trip_id' => $transaction->trip_id,
                    'discount_amount' => $transaction->discount_amount,
                    'used_at' => $transaction->created_at,
                ]
            );
        }

        // Create some additional random usages
        UserCouponUsage::factory(10)->create();
    }
}
