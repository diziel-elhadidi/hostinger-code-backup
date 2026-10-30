<?php

namespace App\Enums\Coupon;

enum ApplicableTo: string
{
    case All = 'all';
    case SpecificVehicleTypes = 'specific_vehicle_types';
}
