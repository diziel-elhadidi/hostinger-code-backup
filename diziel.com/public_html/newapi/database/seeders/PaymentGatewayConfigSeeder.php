<?php

namespace Database\Seeders;

use App\Models\PaymentGatewayConfig;
use Illuminate\Database\Seeder;

class PaymentGatewayConfigSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Create default payment gateway configurations
        $gateways = [
            [
                'gateway_name' => 'stripe',
                'is_active' => true,
                'is_default' => true,
                'config' => [
                    'publishable_key' => 'pk_test_'.str_repeat('a', 24),
                    'secret_key' => 'sk_test_'.str_repeat('a', 24),
                    'webhook_secret' => 'whsec_'.str_repeat('a', 24),
                ],
                'webhook_secret' => 'whsec_'.str_repeat('a', 24),
                'supported_currencies' => ['USD', 'SAR', 'AED', 'EUR', 'GBP'],
                'supported_payment_methods' => ['credit_card', 'debit_card'],
            ],
            [
                'gateway_name' => 'paypal',
                'is_active' => true,
                'is_default' => false,
                'config' => [
                    'client_id' => 'test_client_id',
                    'client_secret' => 'test_client_secret',
                    'mode' => 'sandbox',
                ],
                'webhook_secret' => null,
                'supported_currencies' => ['USD', 'EUR', 'GBP'],
                'supported_payment_methods' => ['credit_card', 'debit_card', 'paypal'],
            ],
            [
                'gateway_name' => 'moyasar',
                'is_active' => false,
                'is_default' => false,
                'config' => [
                    'publishable_key' => 'pk_test_'.str_repeat('a', 32),
                    'secret_key' => 'sk_test_'.str_repeat('a', 32),
                ],
                'webhook_secret' => null,
                'supported_currencies' => ['SAR', 'AED'],
                'supported_payment_methods' => ['credit_card', 'debit_card', 'mada', 'apple_pay'],
            ],
        ];

        foreach ($gateways as $gateway) {
            PaymentGatewayConfig::firstOrCreate(
                ['gateway_name' => $gateway['gateway_name']],
                $gateway
            );
        }
    }
}
