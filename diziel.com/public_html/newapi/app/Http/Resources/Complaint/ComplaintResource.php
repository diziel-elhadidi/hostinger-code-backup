<?php

namespace App\Http\Resources\Complaint;

use App\Http\Resources\User\UserResource;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ComplaintResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $user = $request->user();
        $isOwner = $user && $this->user_id === $user->id;
        $isSuperAdmin = $user && $user->isSuperAdmin();

        return [
            'id' => $this->id,
            'subject' => $this->subject,
            'description' => $this->description,
            'status' => $this->status instanceof \App\Enums\Complaint\Status ? $this->status->value : $this->status,
            'tied_organization_id' => $this->tiedOrganizationId(),
            'platform_resolve_available_at' => $this->when(
                $this->isPending() && $this->tiedOrganizationId() === null,
                fn () => $this->created_at?->copy()->addHours(24)->toIso8601String()
            ),
            'can_resolve' => $user ? $this->userCanResolve($user) : false,
            'user' => new UserResource($this->whenLoaded('user')),
            'complaintable_type' => $this->complaintable_type,
            'complaintable_id' => $this->complaintable_id,
            'complaintable' => $this->whenLoaded('complaintable', function () {
                // Return basic info about the complaintable entity
                if (! $this->complaintable) {
                    return null;
                }

                $type = $this->complaintable_type;
                $entity = $this->complaintable;

                // Return different data based on the type
                if ($type === 'Trip') {
                    return [
                        'id' => $entity->id,
                        'trip_title' => $entity->trip_title,
                        'pickup_address' => $entity->pickup_address,
                        'destination_address' => $entity->destination_address,
                    ];
                } elseif ($type === 'Driver') {
                    return [
                        'id' => $entity->id,
                        'user' => $entity->relationLoaded('user') ? new UserResource($entity->user) : null,
                    ];
                } elseif ($type === 'User') {
                    return new UserResource($entity);
                }

                return null;
            }),
            'resolved_at' => $this->resolved_at?->toIso8601String(),
            'resolver' => new UserResource($this->whenLoaded('resolver')),
            'resolution_notes' => $this->when($isSuperAdmin || $isOwner, $this->resolution_notes),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}

