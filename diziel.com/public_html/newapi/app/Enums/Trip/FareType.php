<?php

namespace App\Enums\Trip;

/** Which published price tier a driver offer or acceptance targets. */
enum FareType: string
{
    case OneWay = 'one_way';
    case RoundTrip = 'round_trip';
}
