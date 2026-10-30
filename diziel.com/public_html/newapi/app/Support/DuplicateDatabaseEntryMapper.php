<?php

namespace App\Support;

use Illuminate\Database\QueryException;
use Illuminate\Validation\ValidationException;

/**
 * Maps duplicate-key database errors to field-level validation errors for consistent API responses.
 */
class DuplicateDatabaseEntryMapper
{
    /**
     * @return ValidationException|null Returns null when the exception is not a duplicate-key violation or cannot be mapped.
     */
    public static function toValidationException(QueryException $e): ?ValidationException
    {
        $sqlState = $e->errorInfo[0] ?? '';
        $code = $e->errorInfo[1] ?? null;

        $isDuplicate = $sqlState === '23000'
            || $code === 1062 // MySQL
            || $code === 19 // SQLite
            || $code === 23505; // PostgreSQL

        if (! $isDuplicate) {
            return null;
        }

        $msg = $e->getMessage();

        $pairs = [
            'email' => ['messages.driver_email_already_used', ['email', 'users_email', 'users.email']],
            'phone' => ['messages.driver_phone_already_used', ['phone', 'users_phone', 'users.phone', 'users_phone_type_unique', 'phone_type']],
            'national_id' => ['messages.driver_national_id_already_used', ['national_id', 'drivers_national_id', 'drivers.national_id']],
        ];

        foreach ($pairs as $field => [$messageKey, $needles]) {
            foreach ($needles as $needle) {
                if (stripos($msg, $needle) !== false) {
                    return ValidationException::withMessages([
                        $field => [trans($messageKey)],
                    ]);
                }
            }
        }

        return null;
    }
}
