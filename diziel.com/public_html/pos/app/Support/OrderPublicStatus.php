<?php

namespace App\Support;

/**
 * Maps internal fulfillment statuses to customer-facing public statuses.
 *
 * This indirection allows internal states to evolve (e.g., adding 'out_for_delivery')
 * without breaking the customer-facing contract.
 */
final class OrderPublicStatus
{
    public const RECEIVED   = 'received';
    public const PREPARING  = 'preparing';
    public const READY      = 'ready';
    public const COMPLETED  = 'completed';
    public const CANCELLED  = 'cancelled';

    private const FULFILLMENT_MAP = [
        OrderFulfillmentStatus::PREPARING => self::PREPARING,
        OrderFulfillmentStatus::READY     => self::READY,
        OrderFulfillmentStatus::COMPLETED => self::COMPLETED,
        OrderFulfillmentStatus::CANCELLED => self::CANCELLED,
    ];

    /** Customer-friendly labels (localizable in the future via i18n keys) */
    public const LABELS = [
        self::RECEIVED  => 'Order Received',
        self::PREPARING => 'Preparing your order',
        self::READY     => 'Ready for pickup',
        self::COMPLETED => 'Order complete',
        self::CANCELLED => 'Order cancelled',
    ];

    public static function fromFulfillment(?string $fulfillment): string
    {
        return self::FULFILLMENT_MAP[$fulfillment ?? ''] ?? self::PREPARING;
    }
}
