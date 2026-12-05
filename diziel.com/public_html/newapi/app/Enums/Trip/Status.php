<?php

namespace App\Enums\Trip;

enum Status: string
{
    case Pending = 'pending';
    case Accepted = 'accepted';
    case Started = 'started';
    case Loading = 'loading';
    case Aging = 'aging';
    case Completed = 'completed';
    case Cancelled = 'cancelled';
}

