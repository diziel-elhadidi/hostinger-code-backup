<?php

namespace App\Http\Resources;
use App\Http\Resources\BaseResource;

use Illuminate\Http\Request;

class RefundResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'id'         => $this->id,
            'order_id'   => $this->order_id,
            'reason'     => $this->reason,
            'total'      => $this->total,
            'status'     => $this->status,
            'cashier'    => [
                'id'   => $this->user->id,
                'name' => $this->user->name,
            ],
            'items' => $this->whenLoaded('items', fn () => $this->items->map(fn ($item) => [
                'order_item_id' => $item->order_item_id,
                'product_name'  => $item->orderItem->product_name,
                'quantity'      => $item->quantity,
                'amount'        => $item->amount,
            ])),
            'payments' => $this->whenLoaded('payments', fn () => $this->payments->map(fn ($p) => [
                'method' => $p->method,
                'amount' => $p->amount,
            ])),
            'created_at' => $this->created_at->toDateTimeString(),
        ];
    }
}
