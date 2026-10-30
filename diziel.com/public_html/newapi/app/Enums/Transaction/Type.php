<?php

namespace App\Enums\Transaction;

enum Type: string
{
    case Payment = 'payment';
    case Refund = 'refund';
    case Withdrawal = 'withdrawal';
    case Deposit = 'deposit';
    case Commission = 'commission';
}
