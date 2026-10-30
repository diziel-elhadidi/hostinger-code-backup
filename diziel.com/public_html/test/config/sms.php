<?php

return [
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
];
