<?php

namespace App\Exceptions\Trip;

use Exception;

class OfferStateException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.invalid_offer_state');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}

