<?php

return [
    // Supported: http_api, smpp, twilio, zentra
    // Kept env name for backward compatibility.
    'default' => env('BROADNET_SMS_METHOD', 'http_api'),
    'broadnet' => [
        'system_id' => env('BROADNET_SYSTEM_ID', ''),
        'password' => env('BROADNET_PASSWORD', ''),
        'master_id' => env('BROADNET_MASTER_ID', ''),
        'api_access_key' => env('BROADNET_API_ACCESS_KEY', ''),
        'web_interface' => env('BROADNET_WEB_INTERFACE', ''),
        'timeout' => env('BROADNET_SMS_TIMEOUT', 30),
        'retry' => env('BROADNET_SMS_RETRY', 3),
        'smpp' => [
            'host' => env('BROADNET_SMPP_HOST', ''),
            'port' => env('BROADNET_SMPP_PORT', 8899),
            'system_type' => env('BROADNET_SMPP_SYSTEM_TYPE', null),
            'enquire_link_interval' => 30,
        ],
    ],
    'twilio' => [
        'account_sid' => env('TWILIO_ACCOUNT_SID', ''),
        'auth_token' => env('TWILIO_AUTH_TOKEN', ''),
        // Accept +E164 or whatsapp:+E164 (prefix added automatically when use_whatsapp=true)
        'from' => env('TWILIO_FROM_NUMBER', ''),
        'use_whatsapp' => env('TWILIO_USE_WHATSAPP', false),
        'timeout' => env('TWILIO_TIMEOUT', 30),
    ],
    'zentra' => [
        'base_url' => env('ZENTRA_BASE_URL', 'https://api.zentramsg.com/v1'),
        'api_token' => env('ZENTRA_API_TOKEN', ''),
        'device_uuid' => env('ZENTRA_DEVICE_UUID', ''),
        'timeout' => env('ZENTRA_TIMEOUT', 30),
    ],
];
