<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Platform Fee Configuration
    |--------------------------------------------------------------------------
    |
    | These values determine how much commission the platform takes from
    | each transaction. You can set either a percentage or a fixed amount.
    |
    */

    'platform_fee_percentage' => env('PLATFORM_FEE_PERCENTAGE', 15),

    'platform_fee_fixed' => env('PLATFORM_FEE_FIXED', 0),

    /*
    |--------------------------------------------------------------------------
    | Payment Currency
    |--------------------------------------------------------------------------
    |
    | Default currency for all transactions.
    |
    */

    'currency' => env('PAYMENT_CURRENCY', 'IQD'),

    /*
    |--------------------------------------------------------------------------
    | Default Payment Gateway
    |--------------------------------------------------------------------------
    |
    | The default payment gateway to use for processing payments.
    | Options: stripe, paypal, etc.
    |
    */

    'default_gateway' => env('DEFAULT_PAYMENT_GATEWAY', 'qicard'),

    /*
    |--------------------------------------------------------------------------
    | Payment Gateway Settings
    |--------------------------------------------------------------------------
    |
    | Configuration for various payment gateways. These can be overridden
    | by entries in the payment_gateway_configs table.
    |
    */

    'gateways' => [
        'qicard' => [
            'base_url' => env('QICARD_BASE_URL', 'https://uat-sandbox-3ds-api.qi.iq/api/v1'),
            'terminal_id' => env('QICARD_TERMINAL_ID'),
            'username' => env('QICARD_USERNAME'),
            'password' => env('QICARD_PASSWORD'),
            'api_key' => env('QICARD_API_KEY'),
            'webhook_public_key' => env('QICARD_WEBHOOK_PUBLIC_KEY'),
            'webhook_secret' => env('QICARD_WEBHOOK_SECRET'),
            'verify_webhook_signature' => env('QICARD_VERIFY_WEBHOOK_SIGNATURE', true),
        ],
        'stripe' => [
            'key' => env('STRIPE_KEY'),
            'secret' => env('STRIPE_SECRET'),
            'webhook_secret' => env('STRIPE_WEBHOOK_SECRET'),
        ],
        'paypal' => [
            'client_id' => env('PAYPAL_CLIENT_ID'),
            'client_secret' => env('PAYPAL_CLIENT_SECRET'),
            'mode' => env('PAYPAL_MODE', 'sandbox'), // sandbox or live
        ],
    ],
];
