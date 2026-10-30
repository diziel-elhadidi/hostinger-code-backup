<?php

namespace App\Http\Resources\User;

use App\Enums\Trip\Status;
use App\Helpers\ImageUrlHelper;
use App\Http\Resources\RoleResource;
use App\Models\Trip;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class UserResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $auth = $request->user();
        $showNationalIdDetails = $auth && ($auth->id === $this->id || $auth->hasAdminAccess());

        // Return relative path with storage prefix (e.g., "storage/users/xxx.jpg")
        // Frontend will handle constructing full URL using VITE_BACKEND_URL
        $photoUrl = ImageUrlHelper::normalize($this->photo_url);

        // Calculate trip statistics efficiently with a single query
        $tripStats = Trip::where('user_id', $this->id)
            ->selectRaw('
                COUNT(*) as total_trips,
                SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as pending_trips,
                SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as accepted_trips,
                SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as started_trips,
                SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as completed_trips,
                SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as cancelled_trips
            ', [
                Status::Pending->value,
                Status::Accepted->value,
                Status::Started->value,
                Status::Completed->value,
                Status::Cancelled->value,
            ])
            ->first();

        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'type' => $this->type?->value ?? 'user',
            'organization_id' => $this->organization_id,
            'organization' => $this->whenLoaded('organization'),
            'phone' => $this->phone,
            'photo_url' => $photoUrl,
            'date_of_birth' => $this->date_of_birth?->format('Y-m-d'),
            'gender' => $this->gender,
            'address' => $this->address,
            'city' => $this->city,
            'state' => $this->state,
            'postal_code' => $this->postal_code,
            'country' => $this->country,
            'rating' => $this->rating ? (float) $this->rating : null,
            'email_verified_at' => $this->email_verified_at?->toIso8601String(),
            'two_factor_enabled' => ! is_null($this->two_factor_confirmed_at),
            'roles' => RoleResource::collection($this->whenLoaded('roles')),
            'permissions' => $this->when($this->resource !== null, fn () => $this->resource->getPermissions()->pluck('slug')->values()->all()),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
            'trip_statistics' => [
                'total_trips' => (int) ($tripStats->total_trips ?? 0),
                'pending_trips' => (int) ($tripStats->pending_trips ?? 0),
                'accepted_trips' => (int) ($tripStats->accepted_trips ?? 0),
                'started_trips' => (int) ($tripStats->started_trips ?? 0),
                'completed_trips' => (int) ($tripStats->completed_trips ?? 0),
                'cancelled_trips' => (int) ($tripStats->cancelled_trips ?? 0),
            ],
            'id_verification_status' => $this->id_verification_status?->value,
            'national_id' => $this->when($showNationalIdDetails, $this->national_id),
            'national_id_front_url' => $this->when($showNationalIdDetails, ImageUrlHelper::normalize($this->national_id_front_path)),
            'national_id_back_url' => $this->when($showNationalIdDetails, ImageUrlHelper::normalize($this->national_id_back_path)),
            'id_rejection_reason' => $this->when($showNationalIdDetails, $this->id_rejection_reason),
            'id_verified_at' => $this->when($showNationalIdDetails, $this->id_verified_at?->toIso8601String()),
            'id_verified_by' => $this->when($showNationalIdDetails, $this->id_verified_by),
            'id_verifier' => $this->when($showNationalIdDetails, $this->whenLoaded('idVerifier', fn () => $this->idVerifier?->only(['id', 'name', 'email']))),
        ];
    }
}
