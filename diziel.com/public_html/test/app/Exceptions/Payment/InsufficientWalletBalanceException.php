<?php

namespace App\Exceptions\Payment;

use Exception;

class InsufficientWalletBalanceException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.insufficient_wallet_balance');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}
