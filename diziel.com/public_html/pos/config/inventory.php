<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Inventory Costing Method (Preparation Only)
    |--------------------------------------------------------------------------
    |
    | This setting is not enforced yet. It exists to prepare future runtime
    | switching between costing modes without changing existing behavior.
    |
    */
    'costing_method' => env('INVENTORY_COSTING_METHOD', 'hybrid_fallback'), // weighted_average | fifo | hybrid_fallback
];
