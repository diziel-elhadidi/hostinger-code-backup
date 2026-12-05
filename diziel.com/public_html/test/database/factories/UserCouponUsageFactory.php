<?php

namespace Database\Factories;

use App\Models\Coupon;
use App\Models\Transaction;
use App\Models\Trip;
use App\Models\User;
use App\Models\UserCouponUsage;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\UserCouponUsage>
 */
class UserCouponUsageFactory extends Factory
{
    /**
     * The name of the factory's corresponding model.
     *
     * @var class-string<\Illuminate\Database\Eloquent\Model>
     */
    protected $model = UserCouponUsage::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        // Try to use existing transactions with coupons first
        $existingTransaction = Transaction::whereNotNull('coupon_id')
            ->whereNotNull('trip_id')
            ->inRandomOrder()
            ->first();

        if ($existingTransaction) {
            return [
                'user_id' => $existingTransaction->user_id,
                'coupon_id' => $existingTransaction->coupon_id,
                'trip_id' => $existingTransaction->trip_id,
                'transaction_id' => $existingTransaction->id,
                'discount_amount' => $existingTransaction->discount_amount ?? $this->faker->randomFloat(2, 5, 100),
                'used_at' => $existingTransaction->created_at ?? $this->faker->dateTimeBetween('-3 months', 'now'),
            ];
        }

        // If no existing transaction with coupon, create new ones
        // Create models first to get their IDs
        $user = User::factory()->create();
        $coupon = Coupon::factory()->create();
        $trip = Trip::factory()->create(['user_id' => $user->id]);
        $discountAmount = $this->faker->randomFloat(2, 5, 100);
        $transaction = Transaction::factory()->create([
            'trip_id' => $trip->id,
            'user_id' => $user->id,
            'coupon_id' => $coupon->id,
            'discount_amount' => $discountAmount,
        ]);

        return [
            'user_id' => $user->id,
            'coupon_id' => $coupon->id,
            'trip_id' => $trip->id,
            'transaction_id' => $transaction->id,
            'discount_amount' => $discountAmount,
            'used_at' => $this->faker->dateTimeBetween('-3 months', 'now'),
        ];
    }

    /**
     * Set usage for a specific user.
     */
    public function forUser(User $user): static
    {
        return $this->state(function (array $attributes) use ($user) {
            $trip = Trip::factory()->create(['user_id' => $user->id]);
            $coupon = Coupon::factory()->create();
            $transaction = Transaction::factory()->create([
                'trip_id' => $trip->id,
                'user_id' => $user->id,
                'coupon_id' => $coupon->id,
                'discount_amount' => $this->faker->randomFloat(2, 5, 100),
            ]);

            return [
                'user_id' => $user->id,
                'coupon_id' => $coupon->id,
                'trip_id' => $trip->id,
                'transaction_id' => $transaction->id,
                'discount_amount' => $transaction->discount_amount,
            ];
        });
    }

    /**
     * Set usage for a specific coupon.
     */
    public function forCoupon(Coupon $coupon): static
    {
        return $this->state(function (array $attributes) use ($coupon) {
            $trip = Trip::factory()->create();
            $discountAmount = $this->faker->randomFloat(2, 5, 100);
            $transaction = Transaction::factory()->create([
                'trip_id' => $trip->id,
                'user_id' => $trip->user_id,
                'coupon_id' => $coupon->id,
                'discount_amount' => $discountAmount,
            ]);

            return [
                'user_id' => $trip->user_id,
                'coupon_id' => $coupon->id,
                'trip_id' => $trip->id,
                'transaction_id' => $transaction->id,
                'discount_amount' => $discountAmount,
            ];
        });
    }

    /**
     * Set usage for a specific trip.
     */
    public function forTrip(Trip $trip): static
    {
        return $this->state(function (array $attributes) use ($trip) {
            $coupon = Coupon::factory()->create();
            $discountAmount = $this->faker->randomFloat(2, 5, 100);
            $transaction = Transaction::factory()->create([
                'trip_id' => $trip->id,
                'user_id' => $trip->user_id,
                'coupon_id' => $coupon->id,
                'discount_amount' => $discountAmount,
            ]);

            return [
                'user_id' => $trip->user_id,
                'coupon_id' => $coupon->id,
                'trip_id' => $trip->id,
                'transaction_id' => $transaction->id,
                'discount_amount' => $discountAmount,
            ];
        });
    }
}
