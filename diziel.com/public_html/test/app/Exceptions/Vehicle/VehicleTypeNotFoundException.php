<?php

namespace App\Exceptions\Vehicle;

use Exception;

class VehicleTypeNotFoundException extends Exception
{
    public function __construct(string $message = 'messages.vehicle_type_not_found')
    {
        // Translate if it's a translation key, otherwise use as-is
        $translatedMessage = str_starts_with($message, 'messages.') ? trans($message) : $message;
        parent::__construct($translatedMessage);
    }
}
