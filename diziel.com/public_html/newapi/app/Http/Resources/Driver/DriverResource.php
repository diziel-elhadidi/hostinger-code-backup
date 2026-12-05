<?php

namespace App\Http\Resources\Driver;

use App\Helpers\ImageUrlHelper;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class DriverResource extends JsonResource
{

    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $user = $this->user;

        if (! $user) {
            throw new \RuntimeException(trans('messages.driver_resource_user_required'));
        }

        return [
            'id' => $this->id,
            'user_id' => $this->user_id,
            'name' => $user->name,
            'email' => $user->email,
            'email_verified_at' => $user->email_verified_at?->toIso8601String(),
            'phone' => $user->phone,
            'photo_url' => ImageUrlHelper::normalize($user->photo_url),
            'date_of_birth' => $user->date_of_birth?->format('Y-m-d'),
            'gender' => $user->gender,
            'address' => $user->address,
            'city' => $user->city,
            'state' => $user->state,
            'postal_code' => $user->postal_code,
            'country' => $user->country,
            'driver_type' => $this->driver_type,
            'national_id' => $this->national_id,
            'governorate_id' => $this->governorate_id,
            'governorate' => $this->whenLoaded('governorate', fn () => [
                'id' => $this->governorate->id,
                'name_ar' => $this->governorate->name_ar,
                'name_en' => $this->governorate->name_en,
                'code' => $this->governorate->code,
            ]),
            'emergency_contact_name' => $this->emergency_contact_name,
            'emergency_contact_phone' => $this->emergency_contact_phone,
            'status' => $this->status?->value,
            'availability_status' => $this->availability_status?->value,
            'verified_at' => $this->verified_at?->toIso8601String(),
            'verified_by' => $this->verified_by,
            'verifier' => $this->whenLoaded('verifier', fn () => [
                'id' => $this->verifier->id,
                'name' => $this->verifier->name,
                'email' => $this->verifier->email,
            ]),
            'verification_notes' => $this->verification_notes,
            'license_number' => $this->license_number,
            'license_class' => $this->license_class,
            'license_type' => $this->license_type,
            'license_degree' => $this->license_degree,
            'license_issue_date' => $this->license_issue_date?->format('Y-m-d'),
            'license_expiry_date' => $this->license_expiry_date?->format('Y-m-d'),
            'license_issuing_state' => $this->license_issuing_state,
            'license_issuing_country' => $this->license_issuing_country,
            'rating' => $this->rating,
            'total_rides' => $this->total_rides,
            'completed_rides' => $this->completed_rides,
            'cancelled_rides' => $this->cancelled_rides,
            'total_earnings' => $this->total_earnings,
            'current_lat' => $this->current_lat,
            'current_lng' => $this->current_lng,
            'current_address' => $this->current_address,
            'location_updated_at' => $this->location_updated_at?->toIso8601String(),
            'joined_at' => $this->joined_at?->format('Y-m-d'),
            'last_active_at' => $this->last_active_at?->toIso8601String(),
            'background_check_status' => $this->background_check_status?->value,
            'background_check_date' => $this->background_check_date?->format('Y-m-d'),
            'drug_test_status' => $this->drug_test_status?->value,
            'drug_test_date' => $this->drug_test_date?->format('Y-m-d'),
            'insurance_provider' => $this->insurance_provider,
            'insurance_policy_number' => $this->insurance_policy_number,
            'insurance_expiry_date' => $this->insurance_expiry_date?->format('Y-m-d'),
            'bank_name' => $this->bank_name,
            'bank_account_holder' => $this->bank_account_holder,
            'bank_account_number_encrypted' => $this->bank_account_number_encrypted,
            'bank_routing_number' => $this->bank_routing_number,
            'sees_consumer_trips' => $this->organization_id !== null
                ? (bool) $this->sees_consumer_trips
                : true,
            'documents' => $this->whenLoaded('documents', fn () => DriverDocumentResource::collection($this->documents)),
            'has_all_documents_verified' => $this->whenLoaded('documents', fn () => $this->hasAllDocumentsVerified()),
            'blocked' => $user->trashed(),
            'blocked_at' => $user->deleted_at?->toIso8601String(),
            'blocked_by' => $user->blocked_by,
            'blocked_by_superadmin' => $user->trashed() ? $user->wasBlockedBySuperAdmin() : false,
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
