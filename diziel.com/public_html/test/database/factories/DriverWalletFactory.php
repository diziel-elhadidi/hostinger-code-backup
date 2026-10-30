<?php

namespace Database\Factories;

use App\Models\Driver;
use App\Models\DriverWallet;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\DriverWallet>
 */
class DriverWalletFactory extends Factory
{
    /**
     * The name of the factory's corresponding model.
     *
     * @var class-string<\Illuminate\Database\Eloquent\Model>
     */
    protected $model = DriverWallet::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $totalEarnings = $this->faker->randomFloat(2, 100, 10000);
        $totalWithdrawn = $this->faker->randomFloat(2, 0, $totalEarnings * 0.8);
        $pendingBalance = $this->faker->randomFloat(2, 0, $totalEarnings * 0.2);
        $balance = $totalEarnings - $totalWithdrawn - $pendingBalance;

        return [
            'driver_id' => Driver::factory(),
            'balance' => max(0, $balance),
            'pending_balance' => $pendingBalance,
            'total_earnings' => $totalEarnings,
            'total_withdrawn' => $totalWithdrawn,
            'currency' => 'USD',
            'is_active' => $this->faker->boolean(90), // 90% chance of being active
            'last_transaction_at' => $this->faker->optional(0.7)->dateTimeBetween('-1 month', 'now'),
        ];
    }

    /**
     * Indicate that the wallet is active.
     */
    public function active(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_active' => true,
        ]);
    }

    /**
     * Indicate that the wallet is inactive.
     */
    public function inactive(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_active' => false,
        ]);
    }

    /**
     * Set wallet with zero balance.
     */
    public function empty(): static
    {
        return $this->state(fn (array $attributes) => [
            'balance' => 0,
            'pending_balance' => 0,
            'total_earnings' => 0,
            'total_withdrawn' => 0,
        ]);
    }

    /**
     * Set wallet with specific balance.
     */
    public function withBalance(float $balance): static
    {
        return $this->state(fn (array $attributes) => [
            'balance' => $balance,
            'total_earnings' => $balance + ($attributes['total_withdrawn'] ?? 0),
        ]);
    }
}
