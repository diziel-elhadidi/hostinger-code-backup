<?php

namespace App\Http\Resources;
use App\Http\Resources\BaseResource;

use Illuminate\Http\Request;

class OrderItemResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'id'           => $this->id,
            'product_id'   => $this->product_id,
            'product_name' => $this->product_name,
            'unit_price'   => $this->unit_price,
            'quantity'     => $this->quantity,
            'discount'     => $this->discount,
            'total'        => $this->total,
        ];
    }
}
