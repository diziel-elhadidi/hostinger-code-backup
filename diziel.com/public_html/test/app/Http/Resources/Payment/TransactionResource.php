<?php

namespace App\Http\Resources\Payment;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TransactionResource extends JsonResource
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
            'transaction_number' => $this->transaction_number,
            'trip_id' => $this->trip_id,
            'user_id' => $this->user_id,
            'driver_id' => $this->driver_id,
            'type' => $this->type?->value,
            'status' => $this->status?->value,
            'amount' => $this->amount,
            'currency' => $this->currency,
            'platform_fee' => $this->platform_fee,
            'platform_fee_amount' => $this->platform_fee_amount,
            'driver_earnings' => $this->driver_earnings,
            'coupon_id' => $this->coupon_id,
            'discount_amount' => $this->discount_amount,
            'final_amount' => $this->final_amount,
            'payment_method' => $this->payment_method?->value,
            'payment_gateway' => $this->payment_gateway,
            'payment_gateway_transaction_id' => $this->payment_gateway_transaction_id,
            'description' => $this->description,
            'processed_at' => $this->processed_at?->toIso8601String(),
            'failed_at' => $this->failed_at?->toIso8601String(),
            'failure_reason' => $this->failure_reason,
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
            'trip' => $this->whenLoaded('trip'),
            'user' => $this->whenLoaded('user'),
            'driver' => $this->whenLoaded('driver'),
            'coupon' => $this->whenLoaded('coupon'),
        ];
    }
}
