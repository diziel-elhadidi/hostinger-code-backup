<?php

namespace App\Exceptions\Payment;

use Exception;

class RefundNotAllowedException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.refund_not_allowed');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}
