<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RoleResource extends JsonResource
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
            'name' => $this->name,
            'slug' => $this->slug,
            'description' => $this->description,
            'is_active' => $this->is_active,
            'permissions_count' => array_key_exists('permissions_count', $this->resource->getAttributes())
                ? (int) $this->permissions_count
                : $this->whenLoaded('permissions', fn () => $this->permissions->count()),
            'users_count' => array_key_exists('users_count', $this->resource->getAttributes())
                ? (int) $this->users_count
                : $this->whenLoaded('users', fn () => $this->users->count()),
            'permissions' => PermissionResource::collection($this->whenLoaded('permissions')),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
