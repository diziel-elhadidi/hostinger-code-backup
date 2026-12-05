<?php

namespace App\Enums\Coupon;

enum Type: string
{
    case Percentage = 'percentage';
    case FixedAmount = 'fixed_amount';
}
