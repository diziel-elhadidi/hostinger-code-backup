<?php

namespace App\Support;

/**
 * Normalizes national ID input so uniqueness checks catch visually "similar" values
 * (spaces, dashes, mixed formatting → same digit sequence).
 */
final class NationalIdNormalizer
{
    public static function normalize(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        $digits = preg_replace('/\D/', '', (string) $value);

        return $digits !== '' ? $digits : null;
    }
}
