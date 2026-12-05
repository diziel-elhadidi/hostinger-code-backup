<?php

namespace App\Http\Resources;

use App\Http\Resources\BaseResource;
use App\Support\OrderFulfillmentStatus;
use Illuminate\Http\Request;

class CustomerResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'id'             => $this->id,
            'name'           => $this->name,
            'phone'          => $this->phone,
            'email'          => $this->email,
            'loyalty_points' => $this->loyalty_points,
            'total_spent'    => (float) $this->total_spent,
            'notes'          => $this->notes,
            'is_active'      => $this->is_active,
            'orders_count'    => $this->whenCounted('orders'),
            'last_order_date' => $this->orders_max_created_at
                ? \Illuminate\Support\Carbon::parse($this->orders_max_created_at)->toDateTimeString()
                : null,
            'recent_orders'  => $this->whenLoaded('recentOrders', fn () =>
                $this->recentOrders->map(fn ($o) => [
                    'id'         => $o->id,
                    'reference'  => $o->reference,
                    'total'      => (float) $o->total,
                    'status'               => $o->status,
                    'fulfillment_status'   => $o->fulfillment_status ?? OrderFulfillmentStatus::PREPARING,
                    'created_at' => $o->created_at->toDateTimeString(),
                ])
            ),
            'created_at' => $this->created_at->toDateTimeString(),
            'updated_at' => $this->updated_at->toDateTimeString(),
        ];
    }
}
