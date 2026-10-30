<?php

namespace App\Exceptions\Complaint;

use Exception;

class ComplaintStateException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.invalid_complaint_state');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}

