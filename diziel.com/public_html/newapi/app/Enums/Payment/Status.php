<?php

namespace App\Enums\Payment;

enum Status: string
{
    case Unpaid = 'unpaid';
    case Pending = 'pending';
    case Paid = 'paid';
    case Refunded = 'refunded';
}
