<?php

namespace App\Enums\Payment;

enum Method: string
{
    case CreditCard = 'credit_card';
    case DebitCard = 'debit_card';
    case Wallet = 'wallet';
    case BankTransfer = 'bank_transfer';
    case Cash = 'cash';
}
