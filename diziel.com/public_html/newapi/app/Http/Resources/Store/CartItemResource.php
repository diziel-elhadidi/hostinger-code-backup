<?php

namespace App\Http\Resources\Store;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CartItemResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $lineSubtotal = null;
        if ($this->relationLoaded('product') && $this->product) {
            $lineSubtotal = round((float) $this->product->price * (int) $this->quantity, 2);
        }

        return [
            'id' => $this->id,
            'product_id' => $this->product_id,
            'quantity' => (int) $this->quantity,
            'line_subtotal' => $lineSubtotal,
            'product' => new ProductResource($this->whenLoaded('product')),
        ];
    }
}
