<?php

namespace Database\Factories;

use App\Enums\Payment\Method as PaymentMethod;
use App\Enums\Transaction\Status;
use App\Enums\Transaction\Type;
use App\Models\Coupon;
use App\Models\Driver;
use App\Models\Transaction;
use App\Models\Trip;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\Transaction>
 */
class TransactionFactory extends Factory
{
    /**
     * The name of the factory's corresponding model.
     *
     * @var class-string<\Illuminate\Database\Eloquent\Model>
     */
    protected $model = Transaction::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $type = $this->faker->randomElement(Type::cases());
        $amount = $this->faker->randomFloat(2, 10, 500);
        $platformFeePercent = $this->faker->numberBetween(5, 15); // 5% to 15%
        $platformFeeAmount = ($amount * $platformFeePercent) / 100;
        $driverEarnings = $amount - $platformFeeAmount;

        $couponId = null;
        $discountAmount = 0;
        if ($this->faker->boolean(30)) { // 30% chance of having a coupon
            $couponId = Coupon::factory();
            $discountAmount = $this->faker->randomFloat(2, 5, min(50, $amount * 0.3));
        }

        $finalAmount = $amount - $discountAmount;
        $status = $this->faker->randomElement(Status::cases());

        return [
            'transaction_number' => Transaction::generateTransactionNumber(),
            'trip_id' => $type === Type::Payment ? Trip::factory() : null,
            'user_id' => User::factory(),
            'driver_id' => ($type === Type::Payment || $type === Type::Commission) ? Driver::factory() : null,
            'type' => $type->value,
            'status' => $status->value,
            'amount' => $amount,
            'currency' => 'USD',
            'platform_fee' => $platformFeePercent,
            'platform_fee_amount' => $platformFeeAmount,
            'driver_earnings' => max(0, $driverEarnings),
            'coupon_id' => $couponId,
            'discount_amount' => $discountAmount,
            'final_amount' => max(0, $finalAmount),
            'payment_method' => $this->faker->randomElement(PaymentMethod::cases())->value,
            'payment_gateway' => $this->faker->optional(0.8)->randomElement(['stripe', 'paypal', 'moyasar']),
            'payment_gateway_transaction_id' => $this->faker->optional(0.7)->uuid(),
            'payment_gateway_response' => $this->faker->optional(0.5)->randomElement([
                ['status' => 'success', 'message' => 'Payment processed'],
                ['status' => 'pending', 'message' => 'Payment pending'],
            ]),
            'description' => $this->faker->optional()->sentence(),
            'metadata' => $this->faker->optional(0.3)->randomElement([
                ['source' => 'mobile_app'],
                ['source' => 'web'],
                ['referral_code' => strtoupper($this->faker->bothify('REF###'))],
            ]),
            'processed_at' => $status === Status::Completed || $status === Status::Processing
                ? $this->faker->dateTimeBetween('-1 week', 'now')
                : null,
            'failed_at' => $status === Status::Failed
                ? $this->faker->dateTimeBetween('-1 week', 'now')
                : null,
            'failure_reason' => $status === Status::Failed
                ? $this->faker->randomElement([
                    'Insufficient funds',
                    'Card declined',
                    'Payment gateway error',
                    'Timeout',
                ])
                : null,
        ];
    }

    /**
     * Indicate that the transaction is a payment.
     */
    public function payment(): static
    {
        return $this->state(function (array $attributes) {
            $trip = Trip::factory()->create();
            $amount = $trip->base_price ?? $this->faker->randomFloat(2, 20, 300);

            return [
                'type' => Type::Payment->value,
                'trip_id' => $trip->id,
                'user_id' => $trip->user_id,
                'driver_id' => $trip->accepted_driver_id,
                'amount' => $amount,
            ];
        });
    }

    /**
     * Indicate that the transaction is completed.
     */
    public function completed(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Completed->value,
            'processed_at' => $this->faker->dateTimeBetween('-1 week', 'now'),
        ]);
    }

    /**
     * Indicate that the transaction is pending.
     */
    public function pending(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Pending->value,
            'processed_at' => null,
        ]);
    }

    /**
     * Indicate that the transaction failed.
     */
    public function failed(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => Status::Failed->value,
            'failed_at' => $this->faker->dateTimeBetween('-1 week', 'now'),
            'failure_reason' => $this->faker->randomElement([
                'Insufficient funds',
                'Card declined',
                'Payment gateway error',
            ]),
        ]);
    }
}
