<?php

namespace App\Enums\Coupon;

enum ApplicableTo: string
{
    case All = 'all';
    case SpecificVehicleTypes = 'specific_vehicle_types';

    /** Store (products) orders only — not valid for trips. */
    case Store = 'store';
}
