<?php

namespace App\Enums\Driver;

enum BackgroundCheckStatus: string
{
    case Pending = 'pending';
    case Passed = 'passed';
    case Failed = 'failed';
}
