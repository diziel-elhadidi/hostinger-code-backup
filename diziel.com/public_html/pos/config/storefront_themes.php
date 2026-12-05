<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Storefront Themes Registry
    |--------------------------------------------------------------------------
    |
    | This registry drives:
    | - validation of vendor store_theme updates
    | - available themes payload in /api/vendor/branding
    | - fallback handling for unknown saved theme IDs
    |
    */
    // Extra themes beyond the built-in 'default' and 'uomo'.
    // Uomo home-* variants are auto-discovered from the uomo/ directory.
    'themes' => [],
];
