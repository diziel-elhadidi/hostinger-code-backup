<?php

namespace App\Enums\Driver;

enum DrugTestStatus: string
{
    case Pending = 'pending';
    case Passed = 'passed';
    case Failed = 'failed';
}
