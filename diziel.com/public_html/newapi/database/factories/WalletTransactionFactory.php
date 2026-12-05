<?php

namespace Database\Factories;

use App\Enums\Wallet\TransactionStatus;
use App\Enums\Wallet\TransactionType;
use App\Models\DriverWallet;
use App\Models\Transaction;
use App\Models\Trip;
use App\Models\WalletTransaction;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\WalletTransaction>
 */
class WalletTransactionFactory extends Factory
{
    /**
     * The name of the factory's corresponding model.
     *
     * @var class-string<\Illuminate\Database\Eloquent\Model>
     */
    protected $model = WalletTransaction::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $type = $this->faker->randomElement(TransactionType::cases());
        $amount = $this->faker->randomFloat(2, 10, 500);
        $balanceBefore = $this->faker->randomFloat(2, 0, 10000);
        $balanceAfter = $type === TransactionType::Credit
            ? $balanceBefore + $amount
            : max(0, $balanceBefore - $amount);

        return [
            'wallet_id' => DriverWallet::factory(),
            'transaction_id' => $this->faker->optional(0.6)->randomElement(
                Transaction::all()->pluck('id')->toArray() ?: [Transaction::factory()]
            ),
            'type' => $type->value,
            'amount' => $amount,
            'balance_before' => $balanceBefore,
            'balance_after' => $balanceAfter,
            'description' => $this->faker->sentence(),
            'reference_type' => $this->faker->optional(0.7)->randomElement(['Trip', 'Withdrawal', 'Refund']),
            'reference_id' => $this->faker->optional(0.7)->numberBetween(1, 100),
            'status' => $this->faker->randomElement(TransactionStatus::cases())->value,
        ];
    }

    /**
     * Indicate that the transaction is a credit.
     */
    public function credit(): static
    {
        return $this->state(function (array $attributes) {
            $balanceBefore = $attributes['balance_before'] ?? $this->faker->randomFloat(2, 0, 10000);
            $amount = $attributes['amount'] ?? $this->faker->randomFloat(2, 10, 500);

            return [
                'type' => TransactionType::Credit->value,
                'amount' => $amount,
                'balance_before' => $balanceBefore,
                'balance_after' => $balanceBefore + $amount,
            ];
        });
    }

    /**
     * Indicate that the transaction is a debit.
     */
    public function debit(): static
    {
        return $this->state(function (array $attributes) {
            $balanceBefore = $attributes['balance_before'] ?? $this->faker->randomFloat(2, 100, 10000);
            $amount = $attributes['amount'] ?? $this->faker->randomFloat(2, 10, min(500, $balanceBefore));

            return [
                'type' => TransactionType::Debit->value,
                'amount' => $amount,
                'balance_before' => $balanceBefore,
                'balance_after' => max(0, $balanceBefore - $amount),
            ];
        });
    }

    /**
     * Indicate that the transaction is completed.
     */
    public function completed(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => TransactionStatus::Completed->value,
        ]);
    }

    /**
     * Indicate that the transaction is pending.
     */
    public function pending(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => TransactionStatus::Pending->value,
        ]);
    }

    /**
     * Indicate that the transaction failed.
     */
    public function failed(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => TransactionStatus::Failed->value,
        ]);
    }

    /**
     * Set transaction related to a trip.
     */
    public function forTrip(Trip $trip): static
    {
        return $this->state(fn (array $attributes) => [
            'reference_type' => 'Trip',
            'reference_id' => $trip->id,
        ]);
    }
}
