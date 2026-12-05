<?php

namespace App\Exceptions\Payment;

use Exception;

class CouponNotFoundException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.coupon_not_found');
        $finalMessage = $message ?? $defaultMessage;
        // Translate if it's a translation key, otherwise use as-is
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}
