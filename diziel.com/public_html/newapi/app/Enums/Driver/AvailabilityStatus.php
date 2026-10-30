<?php

namespace App\Enums\Driver;

enum AvailabilityStatus: string
{
    case Available = 'available';
    case Busy = 'busy';
    case Offline = 'offline';
}
