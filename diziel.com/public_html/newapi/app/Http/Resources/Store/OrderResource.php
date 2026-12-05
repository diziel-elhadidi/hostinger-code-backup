<?php

namespace App\Http\Resources\Store;

use App\Http\Resources\Payment\CouponResource;
use App\Http\Resources\User\UserResource;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class OrderResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'user_id' => $this->user_id,
            'user' => new UserResource($this->whenLoaded('user')),
            'status' => $this->status->value,
            'status_label' => $this->status->label(),
            'status_label_ar' => $this->status->labelAr(),
            'subtotal_amount' => (float) $this->subtotal_amount,
            'discount_amount' => (float) $this->discount_amount,
            'total_amount' => (float) $this->total_amount,
            'coupon' => $this->when(
                $this->relationLoaded('coupon'),
                fn () => $this->coupon ? new CouponResource($this->coupon) : null
            ),
            'shipping_address' => $this->shipping_address,
            'phone' => $this->phone,
            'notes' => $this->notes,
            'items' => OrderItemResource::collection($this->whenLoaded('items')),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
