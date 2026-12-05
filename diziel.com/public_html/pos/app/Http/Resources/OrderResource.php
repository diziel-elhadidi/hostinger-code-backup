<?php

namespace App\Http\Resources;

use App\Http\Resources\BaseResource;
use App\Support\OrderFulfillmentStatus;
use Illuminate\Http\Request;

class OrderResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'id'             => $this->id,
            'reference'      => $this->reference,
            'tracking_token' => $this->tracking_token,
            'channel'        => $this->channel ?? 'pos',
            'status'    => $this->status,
            'fulfillment_status' => $this->fulfillment_status ?? OrderFulfillmentStatus::PREPARING,
            'subtotal'  => $this->subtotal,
            'discount'  => $this->discount,
            'tax'       => $this->tax,
            'total'     => $this->total,
            'change'    => $this->additional['change'] ?? 0,
            'note'      => $this->note,
            'paid_at'   => $this->paid_at?->toDateTimeString(),
            'cashier'   => [
                'id'   => $this->user->id,
                'name' => $this->user->name,
            ],
            'customer' => $this->whenLoaded('customer', fn () => $this->customer ? [
                'id'    => $this->customer->id,
                'name'  => $this->customer->name,
                'phone' => $this->customer->phone,
            ] : null),
            'items'    => OrderItemResource::collection($this->whenLoaded('items')),
            'items_count' => $this->whenCounted('items'),
            'payments' => $this->whenLoaded('payments', fn () => $this->payments->map(fn ($p) => [
                'method' => $p->method,
                'amount' => $p->amount,
            ])),
            'created_at' => $this->created_at->toDateTimeString(),
        ];
    }
}
