<?php

namespace App\Enums\Trip;

enum RouteMode: string
{
    case OneWay = 'one_way';
    case RoundTrip = 'round_trip';
}
