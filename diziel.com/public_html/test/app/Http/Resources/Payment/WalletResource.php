<?php

namespace App\Http\Resources\Payment;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class WalletResource extends JsonResource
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
            'driver_id' => $this->driver_id,
            'balance' => $this->balance,
            'available_balance' => $this->available_balance,
            'pending_balance' => $this->pending_balance,
            'total_earnings' => $this->total_earnings,
            'total_withdrawn' => $this->total_withdrawn,
            'currency' => $this->currency,
            'is_active' => $this->is_active,
            'last_transaction_at' => $this->last_transaction_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
