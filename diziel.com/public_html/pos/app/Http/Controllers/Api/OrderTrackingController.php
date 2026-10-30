<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Services\OrderTrackingService;
use Illuminate\Http\JsonResponse;

class OrderTrackingController extends Controller
{
    public function __construct(private readonly OrderTrackingService $trackingService) {}

    /**
     * GET /store/{vendorSlug}/find/{orderNumber}
     * Returns the tracking token for a given customer-facing order number.
     * Accepts several formats so customers can paste anything from the receipt:
     *   - 35            → sequence_number = 35
     *   - 000035        → sequence_number = 35
     *   - #35           → sequence_number = 35
     *   - ORD-000035    → reference = "ORD-000035" (or sequence 35 fallback)
     *   - WEB-000007    → reference = "WEB-000007"
     * Rate-limited tightly (sequential numbers are easy to enumerate).
     */
    public function findByNumber(string $vendorSlug, string $orderNumber): JsonResponse
    {
        $raw = trim(rawurldecode($orderNumber));
        $raw = ltrim($raw, '#');

        $order = null;

        // Try as a full reference first (ORD-000035 / WEB-000007 / legacy ORD-yymmdd-XXXX)
        if (preg_match('/^(ORD|WEB)-[A-Z0-9-]+$/i', $raw)) {
            $order = $this->trackingService->findByReference($vendorSlug, strtoupper($raw));
        }

        // Otherwise treat as a sequence number (strip leading zeros)
        if (! $order && preg_match('/^\d+$/', $raw)) {
            $number = (int) $raw;
            if ($number >= 1 && $number <= 9_999_999) {
                $order = $this->trackingService->findByNumber($vendorSlug, $number);
            }
        }

        if (! $order) {
            return response()->json(['message' => 'Order not found.'], 404);
        }

        // Backfill the tracking token if missing (legacy orders pre-Order::booted hook).
        if (empty($order->tracking_token)) {
            $order->tracking_token = Order::generateTrackingToken();
            Order::withoutEvents(fn () => $order->save());
        }

        return response()->json([
            'data' => ['tracking_token' => $order->tracking_token],
        ]);
    }

    /** GET /store/{vendorSlug}/track/{trackingToken} */
    public function show(string $vendorSlug, string $trackingToken): JsonResponse
    {
        $token = $this->normalizeToken($trackingToken);

        if ($token === null) {
            return response()->json(['message' => 'Order not found.'], 404);
        }

        $order = $this->trackingService->findByToken($vendorSlug, $token);

        if (! $order) {
            return response()->json(['message' => 'Order not found.'], 404);
        }

        return response()->json([
            'data' => $this->trackingService->buildPayload($order),
        ]);
    }

    /**
     * Validates and normalises the raw token string.
     * Supports two formats:
     *   - Legacy: 32-char lowercase hex  (e.g. a1b2c3d4...)
     *   - New:    TRK-XXXXXXXXXX uppercase (e.g. TRK-8F2K91XQ2A)
     *
     * Returns null when the format is invalid (skip DB lookup entirely).
     */
    private function normalizeToken(string $raw): ?string
    {
        $token = trim($raw);

        // New format: TRK- prefix + 10 unambiguous uppercase chars
        if (preg_match('/^TRK-[A-HJ-NP-Z2-9]{10}$/i', $token)) {
            return strtoupper($token);
        }

        // Legacy format: 32 lowercase hex chars
        if (preg_match('/^[0-9a-f]{32}$/i', $token)) {
            return strtolower($token);
        }

        return null;
    }
}
