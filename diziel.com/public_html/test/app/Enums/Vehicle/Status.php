<?php

namespace App\Enums\Vehicle;

enum Status: string
{
    case Active = 'active';
    case Inactive = 'inactive';
    case Maintenance = 'maintenance';
    case Suspended = 'suspended';
}
