<?php

namespace App\Services;

use App\Models\Order;
use App\Models\OrderTrackingEvent;
use App\Models\Vendor;
use App\Support\OrderFulfillmentStatus;
use Illuminate\Support\Facades\Storage;

class OrderTrackingService
{
    private const STATUS_META = [
        OrderFulfillmentStatus::PREPARING => [
            'label'       => 'Preparing your order',
            'description' => 'Our kitchen has received your order and is working on it',
            'icon'        => 'chef-hat',
            'color'       => 'orange',
            'progress'    => 33,
        ],
        OrderFulfillmentStatus::READY => [
            'label'       => 'Your order is ready!',
            'description' => 'Your order is ready — come pick it up',
            'icon'        => 'bell',
            'color'       => 'blue',
            'progress'    => 75,
        ],
        OrderFulfillmentStatus::COMPLETED => [
            'label'       => 'Order complete',
            'description' => 'Your order has been fulfilled. Enjoy!',
            'icon'        => 'check-circle',
            'color'       => 'green',
            'progress'    => 100,
        ],
        OrderFulfillmentStatus::CANCELLED => [
            'label'       => 'Order cancelled',
            'description' => 'This order has been cancelled',
            'icon'        => 'x-circle',
            'color'       => 'red',
            'progress'    => 0,
        ],
    ];

    public function __construct(
        private readonly KitchenQueueService $queue,
    ) {}

    /**
     * Find an order by vendor slug + customer-facing sequence number.
     * Also matches against `reference` so that legacy orders without a
     * sequence_number (or where padding differs) can still be looked up.
     */
    public function findByNumber(string $vendorSlug, int $number): ?Order
    {
        $vendor = $this->resolveVendor($vendorSlug);
        if (! $vendor) {
            return null;
        }

        $padded = str_pad((string) $number, 6, '0', STR_PAD_LEFT);

        return Order::where('vendor_id', $vendor->id)
            ->where(function ($q) use ($number, $padded) {
                $q->where('sequence_number', $number)
                    ->orWhere('reference', 'ORD-' . $padded)
                    ->orWhere('reference', 'WEB-' . $padded);
            })
            ->orderByDesc('created_at')
            ->first(['id', 'reference', 'tracking_token', 'sequence_number']);
    }

    /** Find an order by vendor slug + full reference (e.g. ORD-000035). */
    public function findByReference(string $vendorSlug, string $reference): ?Order
    {
        $vendor = $this->resolveVendor($vendorSlug);
        if (! $vendor) {
            return null;
        }

        return Order::where('vendor_id', $vendor->id)
            ->where('reference', $reference)
            ->orderByDesc('created_at')
            ->first(['id', 'reference', 'tracking_token', 'sequence_number']);
    }

    /**
     * Resolve a vendor by slug. Accepts any operational state (active / trial)
     * and falls back to the legacy `is_active` flag for older vendor rows that
     * do not have a `status` column populated.
     */
    private function resolveVendor(string $vendorSlug): ?Vendor
    {
        return Vendor::where('slug', $vendorSlug)
            ->where(function ($q) {
                $q->whereIn('status', ['active', 'trial'])
                    ->orWhere(function ($q2) {
                        $q2->whereNull('status')->where('is_active', true);
                    });
            })
            ->first();
    }

    /** Find an order by vendor slug + tracking token (supports both token formats). */
    public function findByToken(string $vendorSlug, string $token): ?Order
    {
        $vendor = Vendor::where('slug', $vendorSlug)
            ->where('status', 'active')
            ->first();

        if (! $vendor) {
            return null;
        }

        return Order::with([
                'items:id,order_id,product_name,unit_price,quantity,total',
                'branch:id,name',
                'vendor:id,name,store_name,logo_url,primary_color,currency,slug',
                'trackingEvents',
            ])
            ->where('vendor_id', $vendor->id)
            ->where('tracking_token', $token)
            ->first();
    }

    public function buildPayload(Order $order): array
    {
        $fulfillment = $order->fulfillment_status ?? OrderFulfillmentStatus::PREPARING;
        $meta        = self::STATUS_META[$fulfillment] ?? self::STATUS_META[OrderFulfillmentStatus::PREPARING];
        $isCancelled = $fulfillment === OrderFulfillmentStatus::CANCELLED;
        $isTerminal  = in_array($fulfillment, [OrderFulfillmentStatus::COMPLETED, OrderFulfillmentStatus::CANCELLED], true);

        $queuePosition = $isCancelled || $isTerminal ? 0 : $this->queue->getPosition($order);

        return [
            'order_number'       => $order->sequence_number ? '#' . $order->sequence_number : $order->reference,
            'tracking_token'     => $order->tracking_token,
            'channel'            => $order->channel,
            'status'             => array_merge(['key' => $fulfillment], $meta),
            'queue_position'     => $queuePosition,
            'queue_label'        => $queuePosition > 0
                                        ? $this->queue->getLabel($queuePosition)
                                        : ($fulfillment === OrderFulfillmentStatus::PREPARING ? 'Your order is being prepared' : null),
            'estimated_ready_at' => $order->estimated_ready_at?->toIso8601String(),
            'total'              => (float) $order->total,
            'currency'           => $order->vendor?->currency ?? 'USD',
            'branch'             => ['name' => $order->branch?->name],
            'vendor'             => $this->vendorPayload($order->vendor),
            'items'              => $this->mapItems($order),
            'timeline'           => $this->buildTimeline($order),
            'customer_name'      => $order->customer_name,
            'created_at'         => $order->created_at?->toIso8601String(),
            'is_terminal'        => $isTerminal,
        ];
    }

    private function mapItems(Order $order): array
    {
        return $order->items->map(fn ($i) => [
            'name'  => $i->product_name,
            'qty'   => (float) $i->quantity,
            'price' => (float) $i->unit_price,
            'total' => (float) $i->total,
        ])->all();
    }

    /**
     * Build timeline from real OrderTrackingEvent records.
     * Falls back to status-derived synthetic steps if no events exist yet.
     */
    private function buildTimeline(Order $order): array
    {
        $events = $order->relationLoaded('trackingEvents')
            ? $order->trackingEvents
            : OrderTrackingEvent::where('order_id', $order->id)
                ->orderBy('created_at')
                ->get();

        if ($events->isNotEmpty()) {
            return $events->map(fn (OrderTrackingEvent $e) => [
                'key'       => $e->status,
                'label'     => $e->public_label,
                'message'   => $e->message,
                'done'      => true,
                'active'    => false,
                'cancelled' => false,
                'timestamp' => $e->created_at?->toIso8601String(),
            ])->all();
        }

        // Synthetic fallback (for backfill or orders before Observer was deployed)
        return $this->buildSyntheticTimeline($order);
    }

    private function buildSyntheticTimeline(Order $order): array
    {
        $fulfillment = $order->fulfillment_status ?? OrderFulfillmentStatus::PREPARING;
        $isCancelled = $fulfillment === OrderFulfillmentStatus::CANCELLED;

        $steps = [
            ['key' => 'received',  'label' => 'Order Received'],
            ['key' => 'preparing', 'label' => 'Preparing'],
            ['key' => 'ready',     'label' => 'Ready'],
            ['key' => 'completed', 'label' => 'Completed'],
        ];

        $activeIndex = match ($fulfillment) {
            OrderFulfillmentStatus::PREPARING => 1,
            OrderFulfillmentStatus::READY     => 2,
            OrderFulfillmentStatus::COMPLETED => 3,
            default                           => 0,
        };

        return array_map(function (array $step, int $i) use ($activeIndex, $isCancelled, $order) {
            return [
                'key'       => $step['key'],
                'label'     => $step['label'],
                'message'   => null,
                'done'      => ! $isCancelled && $i < $activeIndex,
                'active'    => ! $isCancelled && $i === $activeIndex,
                'cancelled' => $isCancelled,
                'timestamp' => $step['key'] === 'received' ? $order->created_at?->toIso8601String() : null,
            ];
        }, $steps, array_keys($steps));
    }

    private function vendorPayload(?Vendor $vendor): array
    {
        if (! $vendor) {
            return [];
        }

        $logoUrl = null;
        if (is_string($vendor->logo_url) && $vendor->logo_url !== '') {
            $logoUrl = Storage::disk('public')->url($vendor->logo_url);
        }

        return [
            'name'          => (is_string($vendor->store_name) && trim($vendor->store_name) !== '')
                ? trim($vendor->store_name)
                : $vendor->name,
            'logo_url'      => $logoUrl,
            'primary_color' => $vendor->primary_color ?? '#0f172a',
        ];
    }
}
