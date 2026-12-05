<?php

namespace App\Enums\TripSegment;

enum Status: string
{
    case Pending = 'pending';
    case Started = 'started';
    case Loading = 'loading';
    case Aging = 'aging';
    case Completed = 'completed';
}
