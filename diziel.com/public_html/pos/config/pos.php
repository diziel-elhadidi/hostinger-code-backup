<?php

return [

    /*
    | When true, the first GET /api/devices request may create a default POS device
    | if the vendor has branches but no devices. Used for local development.
    | Ignored unless APP_ENV=local (see DeviceController).
    */
    'auto_create_device' => env('POS_AUTO_CREATE_DEVICE', true),

    // Session device expiry threshold (days).
    'device_expiry_days' => (int) env('POS_DEVICE_EXPIRY_DAYS', 60),

    // Optional cap; 0 disables the per-user limit.
    'max_devices_per_user' => (int) env('POS_MAX_DEVICES_PER_USER', 0),

    // Strategy when user exceeds max devices: 'prune_oldest' or 'block_new_login'.
    'max_devices_strategy' => env('POS_MAX_DEVICES_STRATEGY', 'prune_oldest'),

];
