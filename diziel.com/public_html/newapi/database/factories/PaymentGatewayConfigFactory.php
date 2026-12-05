<?php

namespace Database\Factories;

use App\Models\PaymentGatewayConfig;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\PaymentGatewayConfig>
 */
class PaymentGatewayConfigFactory extends Factory
{
    /**
     * The name of the factory's corresponding model.
     *
     * @var class-string<\Illuminate\Database\Eloquent\Model>
     */
    protected $model = PaymentGatewayConfig::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $gatewayName = $this->faker->randomElement(['stripe', 'paypal', 'moyasar', 'tap']);

        $configs = [
            'stripe' => [
                'publishable_key' => 'pk_test_'.str_repeat('a', 24),
                'secret_key' => 'sk_test_'.str_repeat('a', 24),
                'webhook_secret' => 'whsec_'.str_repeat('a', 24),
            ],
            'paypal' => [
                'client_id' => $this->faker->uuid(),
                'client_secret' => $this->faker->uuid(),
                'mode' => 'sandbox',
            ],
            'moyasar' => [
                'publishable_key' => 'pk_test_'.str_repeat('a', 32),
                'secret_key' => 'sk_test_'.str_repeat('a', 32),
            ],
            'tap' => [
                'api_key' => 'sk_test_'.str_repeat('a', 32),
            ],
        ];

        return [
            'gateway_name' => $gatewayName,
            'is_active' => $this->faker->boolean(70), // 70% chance of being active
            'is_default' => false,
            'config' => $configs[$gatewayName] ?? [],
            'webhook_secret' => $this->faker->optional(0.6)->sha256(),
            'supported_currencies' => ['USD', 'SAR', 'AED'],
            'supported_payment_methods' => $this->faker->randomElements(
                ['credit_card', 'debit_card', 'bank_transfer', 'wallet'],
                $this->faker->numberBetween(2, 4)
            ),
        ];
    }

    /**
     * Indicate that the gateway is active.
     */
    public function active(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_active' => true,
        ]);
    }

    /**
     * Indicate that the gateway is inactive.
     */
    public function inactive(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_active' => false,
        ]);
    }

    /**
     * Indicate that the gateway is the default.
     */
    public function default(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_active' => true,
            'is_default' => true,
        ]);
    }

    /**
     * Set gateway to Stripe.
     */
    public function stripe(): static
    {
        return $this->state(fn (array $attributes) => [
            'gateway_name' => 'stripe',
            'config' => [
                'publishable_key' => 'pk_test_'.str_repeat('a', 24),
                'secret_key' => 'sk_test_'.str_repeat('a', 24),
                'webhook_secret' => 'whsec_'.str_repeat('a', 24),
            ],
        ]);
    }

    /**
     * Set gateway to PayPal.
     */
    public function paypal(): static
    {
        return $this->state(fn (array $attributes) => [
            'gateway_name' => 'paypal',
            'config' => [
                'client_id' => $this->faker->uuid(),
                'client_secret' => $this->faker->uuid(),
                'mode' => 'sandbox',
            ],
        ]);
    }

    /**
     * Set gateway to Moyasar.
     */
    public function moyasar(): static
    {
        return $this->state(fn (array $attributes) => [
            'gateway_name' => 'moyasar',
            'config' => [
                'publishable_key' => 'pk_test_'.str_repeat('a', 32),
                'secret_key' => 'sk_test_'.str_repeat('a', 32),
            ],
        ]);
    }
}
