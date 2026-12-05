<?php

namespace App\Http\Resources;
use App\Http\Resources\BaseResource;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class ProductResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'vendor_id'           => $this->vendor_id,
            'id'                  => $this->id,
            'name'                => $this->name,
            'sku'                 => $this->sku,
            'barcode'             => $this->barcode,
            'price'               => $this->price,
            'cost'                => $this->cost,
            'unit'                => $this->unit,
            'image'               => $this->image,
            'image_url'           => is_string($this->image) && $this->image !== ''
                ? (str_starts_with($this->image, 'http://') || str_starts_with($this->image, 'https://')
                    ? $this->image
                    : Storage::disk('public')->url($this->image).'?v='.$this->updated_at?->timestamp)
                : null,
            'track_stock'         => $this->track_stock,
            'low_stock_threshold' => $this->low_stock_threshold,
            'available_qty'       => $this->when(
                $this->track_stock && array_key_exists('available_qty', $this->resource->getAttributes()),
                // No balance row for the selected warehouse means the product was never
                // received there → treat as out of stock (0) instead of unknown (null).
                fn () => $this->available_qty !== null ? (float) $this->available_qty : 0.0,
            ),
            'is_active'           => $this->is_active,
            'is_published'        => $this->is_published,
            'is_online'           => $this->is_online,
            'has_options'         => $this->options()->exists(),
            'description'         => $this->description,
            'category'            => $this->whenLoaded('category', fn () => [
                'id'   => $this->category->id,
                'name' => $this->category->name,
            ]),
            'created_at' => $this->created_at->toDateTimeString(),
            'updated_at' => $this->updated_at->toDateTimeString(),
        ];
    }
}
