<?php

namespace App\Exceptions;

use RuntimeException;

class TransferStateException extends RuntimeException
{
    public function __construct(
        string $message,
        private readonly string $errorCode = 'invalid_transfer_state',
        private readonly int $status = 409
    ) {
        parent::__construct($message);
    }

    public function errorCode(): string
    {
        return $this->errorCode;
    }

    public function status(): int
    {
        return $this->status;
    }
}
