<?php

namespace App\Exceptions\Complaint;

use Exception;

class ComplaintNotFoundException extends Exception
{
    public function __construct(?string $message = null)
    {
        $defaultMessage = trans('messages.complaint_not_found');
        $finalMessage = $message ?? $defaultMessage;
        if (str_starts_with($finalMessage, 'messages.')) {
            $finalMessage = trans($finalMessage);
        }
        parent::__construct($finalMessage);
    }
}

