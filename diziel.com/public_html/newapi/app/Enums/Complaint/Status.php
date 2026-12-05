<?php

namespace App\Enums\Complaint;

enum Status: string
{
    case Pending = 'pending';
    case Resolved = 'resolved';
}

