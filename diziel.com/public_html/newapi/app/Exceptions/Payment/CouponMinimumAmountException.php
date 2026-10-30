<?php

namespace App\Exceptions\Payment;

use Exception;

class CouponMinimumAmountException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.coupon_minimum_amount_not_met');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}
