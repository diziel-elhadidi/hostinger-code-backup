<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Custom domain (white-label hostname)
    |--------------------------------------------------------------------------
    |
    | When false: host-based public branding lookup is disabled; PUT ignores
    | branding_domain; the React theme modal hides the domain field.
    | Set BRANDING_CUSTOM_DOMAIN_ENABLED=true in .env to re-enable.
    |
    */

    'custom_domain_enabled' => (bool) env('BRANDING_CUSTOM_DOMAIN_ENABLED', false),

];
