<?php

namespace App\Services;

use App\Models\Order;

class TrackingLinkService
{
    public function trackingUrl(Order $order): string
    {
        $slug  = $order->vendor?->slug ?? '';
        $token = $order->tracking_token ?? '';
        return url("/track/{$slug}/{$token}");
    }

    /** Full text for WhatsApp — includes emoji + URL */
    public function whatsAppText(Order $order): string
    {
        $url    = $this->trackingUrl($order);
        $vendor = $order->vendor?->store_name ?: $order->vendor?->name ?? 'the restaurant';
        $ref    = $order->reference;

        return "✅ Order *{$ref}* confirmed at {$vendor}!\n\nTrack your order:\n{$url}";
    }

    /** Clickable wa.me link — share directly from a web UI */
    public function whatsAppShareUrl(Order $order): string
    {
        return 'https://wa.me/?text=' . rawurlencode($this->whatsAppText($order));
    }

    /** Ultra-compact SMS-friendly text (≤160 chars where possible) */
    public function smsText(Order $order): string
    {
        $url    = $this->trackingUrl($order);
        $vendor = mb_substr($order->vendor?->name ?? '', 0, 20);

        return "Order confirmed at {$vendor}. Track: {$url}";
    }
}
