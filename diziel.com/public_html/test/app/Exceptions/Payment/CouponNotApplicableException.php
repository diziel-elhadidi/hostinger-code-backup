<?php

namespace App\Exceptions\Payment;

use Exception;

class CouponNotApplicableException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.coupon_not_applicable');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}
