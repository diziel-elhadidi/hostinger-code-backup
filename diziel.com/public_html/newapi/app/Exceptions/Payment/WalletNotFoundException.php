<?php

namespace App\Exceptions\Payment;

use Exception;

class WalletNotFoundException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.wallet_not_found');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}
