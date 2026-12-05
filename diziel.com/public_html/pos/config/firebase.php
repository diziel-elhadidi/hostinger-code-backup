<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Service account JSON (never commit this file)
    |--------------------------------------------------------------------------
    |
    | Absolute path or path relative to base_path(), e.g. storage_path('credentials/firebase.json')
    |
    */
    'credentials_path' => env('FIREBASE_CREDENTIALS_PATH'),

    /*
    |--------------------------------------------------------------------------
    | GA4 Measurement Protocol (same Firebase project)
    |--------------------------------------------------------------------------
    |
    | Create a Measurement Protocol API secret in GA4 Admin → Data streams.
    |
    */
    'measurement_id' => env('FIREBASE_MEASUREMENT_ID'),

    'measurement_api_secret' => env('FIREBASE_MEASUREMENT_API_SECRET'),

    /*
    |--------------------------------------------------------------------------
    | Firebase Web (FCM + Analytics client) — public keys only
    |--------------------------------------------------------------------------
    */
    'web_api_key' => env('FIREBASE_WEB_API_KEY', env('VITE_FIREBASE_API_KEY')),

    'web_app_id' => env('FIREBASE_WEB_APP_ID', env('VITE_FIREBASE_APP_ID')),

    'web_messaging_sender_id' => env('FIREBASE_WEB_MESSAGING_SENDER_ID', env('VITE_FIREBASE_MESSAGING_SENDER_ID')),

    'web_project_id' => env('FIREBASE_WEB_PROJECT_ID', env('VITE_FIREBASE_PROJECT_ID')),

    'web_auth_domain' => env('FIREBASE_WEB_AUTH_DOMAIN', env('VITE_FIREBASE_AUTH_DOMAIN')),

];
