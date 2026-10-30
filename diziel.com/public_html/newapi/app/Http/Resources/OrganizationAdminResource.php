<?php

namespace App\Http\Resources;

use App\Http\Resources\RoleResource;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\User
 */
class OrganizationAdminResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'phone' => $this->phone,
            'type' => $this->type?->value ?? 'admin',
            'organization_id' => $this->organization_id,
            'blocked' => $this->trashed(),
            'blocked_at' => $this->deleted_at?->toIso8601String(),
            'blocked_by' => $this->blocked_by,
            'blocked_by_superadmin' => $this->trashed() ? $this->wasBlockedBySuperAdmin() : false,
            'roles' => RoleResource::collection($this->whenLoaded('roles')),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
