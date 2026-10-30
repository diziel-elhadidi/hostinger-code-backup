<?php

namespace Database\Factories;

use App\Enums\Coupon\ApplicableTo;
use App\Enums\Coupon\Type;
use App\Models\Coupon;
use App\Models\User;
use App\Models\VehicleType;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\Coupon>
 */
class CouponFactory extends Factory
{
    /**
     * The name of the factory's corresponding model.
     *
     * @var class-string<\Illuminate\Database\Eloquent\Model>
     */
    protected $model = Coupon::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $type = $this->faker->randomElement(Type::cases());
        $value = $type === Type::Percentage
            ? $this->faker->numberBetween(5, 50) // 5% to 50%
            : $this->faker->randomFloat(2, 5, 100); // $5 to $100

        $applicableTo = $this->faker->randomElement(ApplicableTo::cases());
        $vehicleTypes = null;

        if ($applicableTo === ApplicableTo::SpecificVehicleTypes) {
            $vehicleTypes = VehicleType::active()
                ->inRandomOrder()
                ->limit($this->faker->numberBetween(1, 3))
                ->pluck('id')
                ->toArray();
        }

        $validFrom = $this->faker->dateTimeBetween('-1 month', '+1 month');
        $validUntil = $this->faker->dateTimeBetween($validFrom, '+3 months');

        return [
            'code' => strtoupper($this->faker->unique()->bothify('??##??##')),
            'type' => $type->value,
            'value' => $value,
            'min_order_amount' => $this->faker->optional(0.7)->randomFloat(2, 10, 500),
            'max_discount' => $type === Type::Percentage
                ? $this->faker->optional(0.5)->randomFloat(2, 20, 200)
                : null,
            'usage_limit' => $this->faker->optional(0.6)->numberBetween(10, 1000),
            'used_count' => 0,
            'user_limit' => $this->faker->numberBetween(1, 5),
            'valid_from' => $validFrom,
            'valid_until' => $validUntil,
            'is_active' => $this->faker->boolean(80), // 80% chance of being active
            'applicable_to' => $applicableTo->value,
            'vehicle_types' => $vehicleTypes,
            'description' => $this->faker->optional()->sentence(),
            'created_by' => User::factory(),
        ];
    }

    /**
     * Indicate that the coupon is active.
     */
    public function active(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_active' => true,
            'valid_from' => now()->subDays(7),
            'valid_until' => now()->addMonths(3),
        ]);
    }

    /**
     * Indicate that the coupon is inactive.
     */
    public function inactive(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_active' => false,
        ]);
    }

    /**
     * Indicate that the coupon is expired.
     */
    public function expired(): static
    {
        return $this->state(fn (array $attributes) => [
            'valid_until' => $this->faker->dateTimeBetween('-1 month', '-1 day'),
        ]);
    }

    /**
     * Indicate that the coupon is a percentage type.
     */
    public function percentage(?float $percentage = null): static
    {
        return $this->state(fn (array $attributes) => [
            'type' => Type::Percentage->value,
            'value' => $percentage ?? $this->faker->numberBetween(5, 50),
        ]);
    }

    /**
     * Indicate that the coupon is a fixed amount type.
     */
    public function fixedAmount(?float $amount = null): static
    {
        return $this->state(fn (array $attributes) => [
            'type' => Type::FixedAmount->value,
            'value' => $amount ?? $this->faker->randomFloat(2, 5, 100),
        ]);
    }

    /**
     * Indicate that the coupon is applicable to all vehicle types.
     */
    public function applicableToAll(): static
    {
        return $this->state(fn (array $attributes) => [
            'applicable_to' => ApplicableTo::All->value,
            'vehicle_types' => null,
        ]);
    }

    /**
     * Indicate that the coupon is applicable to specific vehicle types.
     */
    public function applicableToVehicleTypes(?array $vehicleTypeIds = null): static
    {
        return $this->state(function (array $attributes) use ($vehicleTypeIds) {
            $ids = $vehicleTypeIds ?? VehicleType::active()
                ->inRandomOrder()
                ->limit($this->faker->numberBetween(1, 3))
                ->pluck('id')
                ->toArray();

            return [
                'applicable_to' => ApplicableTo::SpecificVehicleTypes->value,
                'vehicle_types' => $ids,
            ];
        });
    }
}
