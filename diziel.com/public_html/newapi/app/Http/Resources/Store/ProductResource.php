<?php

namespace App\Http\Resources\Store;

use App\Helpers\ImageUrlHelper;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProductResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $imageUrl = ImageUrlHelper::normalize($this->image_url);

        return [
            'id' => $this->id,
            'name_ar' => $this->name_ar,
            'name_en' => $this->name_en,
            'description_ar' => $this->description_ar,
            'description_en' => $this->description_en,
            'price' => (float) $this->price,
            'image_url' => $imageUrl,
            'is_active' => $this->is_active,
            'stock_quantity' => $this->stock_quantity,
            'created_by' => $this->whenLoaded('creator', fn () => $this->created_by),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
