<?php

namespace App\Support;

final class OrderFulfillmentStatus
{
    public const PREPARING = 'preparing';

    public const READY = 'ready';

    public const COMPLETED = 'completed';

    public const CANCELLED = 'cancelled';

    /** @return list<string> */
    public static function values(): array
    {
        return [self::PREPARING, self::READY, self::COMPLETED, self::CANCELLED];
    }

    public static function isValid(?string $value): bool
    {
        return is_string($value) && in_array($value, self::values(), true);
    }

    /**
     * Staff may move fulfillment in any direction (e.g. completed → preparing) for corrections.
     *
     * @return list<string>
     */
    public static function allowedTransitionsFrom(string $from): array
    {
        return self::values();
    }
}
