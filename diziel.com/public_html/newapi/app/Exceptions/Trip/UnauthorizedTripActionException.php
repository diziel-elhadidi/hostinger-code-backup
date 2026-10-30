<?php

namespace App\Exceptions\Trip;

use Exception;

class UnauthorizedTripActionException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.unauthorized_trip_action');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}

