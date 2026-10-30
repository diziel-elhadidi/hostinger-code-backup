<?php

namespace App\Exceptions\Payment;

use Exception;

class PaymentProcessingException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.payment_processing_failed');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}
