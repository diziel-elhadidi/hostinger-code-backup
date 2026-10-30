<?php

namespace App\Exceptions\Payment;

use Exception;

class CouponUsageLimitExceededException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.coupon_usage_limit_exceeded');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}
