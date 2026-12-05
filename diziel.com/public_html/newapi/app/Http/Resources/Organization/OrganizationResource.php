<?php

namespace App\Http\Resources\Organization;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class OrganizationResource extends JsonResource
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
            'phone' => $this->phone,
            'email' => $this->email,
            'address' => $this->address,
            'governorate_id' => $this->governorate_id,
            'governorate' => $this->whenLoaded('governorate'),
            'type' => $this->type?->value ?? $this->type,
            'type_label' => $this->type?->label() ?? null,
            'status' => $this->status,
            'id_card_image' => $this->id_card_image ? asset('storage/'.$this->id_card_image) : null,
            'utility_receipt' => $this->utility_receipt ? asset('storage/'.$this->utility_receipt) : null,
            'commercial_register' => $this->commercial_register ? asset('storage/'.$this->commercial_register) : null,
            'tax_card' => $this->tax_card ? asset('storage/'.$this->tax_card) : null,
            'tenant_admin' => $this->whenLoaded('tenantAdmin'),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
