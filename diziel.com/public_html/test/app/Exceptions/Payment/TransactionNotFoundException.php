<?php

namespace App\Exceptions\Payment;

use Exception;

class TransactionNotFoundException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.transaction_not_found');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}
