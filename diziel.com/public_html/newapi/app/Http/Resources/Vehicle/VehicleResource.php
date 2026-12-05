<?php

namespace App\Http\Resources\Vehicle;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class VehicleResource extends JsonResource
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
            'driver_id' => $this->driver_id,
            'organization_id' => $this->whenLoaded('driver', fn () => $this->driver->organization_id),
            'driver' => $this->whenLoaded('driver', function () {
                return [
                    'id' => $this->driver->id,
                    'name' => $this->driver->user->name ?? null,
                    'email' => $this->driver->user->email ?? null,
                ];
            }),
            'make' => $this->make,
            'model' => $this->model,
            'year' => $this->year,
            'color' => $this->color,
            'license_plate' => $this->license_plate,
            'vin' => $this->vin,
            'chassis_number' => $this->chassis_number,
            'engine_number' => $this->engine_number,
            'part_type' => $this->part_type?->value,
            'head_id' => $this->head_id,
            'head' => $this->whenLoaded('head', function () {
                return [
                    'id' => $this->head->id,
                    'license_plate' => $this->head->license_plate,
                    'make' => $this->head->make,
                    'model' => $this->head->model,
                ];
            }),
            'trailers' => $this->whenLoaded('trailers', function () {
                return $this->trailers->map(function ($trailer) {
                    return [
                        'id' => $trailer->id,
                        'license_plate' => $trailer->license_plate,
                        'make' => $trailer->make,
                        'model' => $trailer->model,
                        'chassis_number' => $trailer->chassis_number,
                        'engine_number' => $trailer->engine_number, // Should be null for trailers
                        'number_of_axles' => $trailer->number_of_axles,
                        'max_load' => $trailer->max_load,
                        'length' => $trailer->length,
                        'part_type' => $trailer->part_type?->value,
                        'photos' => $trailer->photos,
                        'status' => $trailer->status?->value,
                        'verification_status' => $trailer->verification_status?->value,
                        'year' => $trailer->year,
                        'color' => $trailer->color,
                    ];
                });
            }),
            'vehicle_type' => $this->whenLoaded('vehicleType', function () {
                return [
                    'id' => $this->vehicleType->id,
                    'name' => $this->vehicleType->name,
                    'name_ar' => $this->vehicleType->name_ar,
                ];
            }) ?? $this->vehicle_type_id,
            'fuel_type' => $this->fuel_type,
            'transmission' => $this->transmission,
            'doors' => $this->doors,
            'seats' => $this->seats,
            'number_of_axles' => $this->number_of_axles,
            'max_load' => $this->max_load,
            'length' => $this->length,
            'is_primary' => $this->is_primary,
            'status' => $this->status?->value,
            'verification_status' => $this->verification_status?->value,
            'verification_date' => $this->verification_date?->toIso8601String(),
            'verified_by' => $this->verified_by,
            'verifier' => $this->whenLoaded('verifier', function () {
                return [
                    'id' => $this->verifier->id,
                    'name' => $this->verifier->name,
                    'email' => $this->verifier->email,
                ];
            }),
            'verification_notes' => $this->verification_notes,
            'registration_number' => $this->registration_number,
            'registration_expiry' => $this->registration_expiry?->format('Y-m-d'),
            'registration_state' => $this->registration_state,
            'insurance_provider' => $this->insurance_provider,
            'insurance_policy_number' => $this->insurance_policy_number,
            'insurance_expiry' => $this->insurance_expiry?->format('Y-m-d'),
            'inspection_date' => $this->inspection_date?->format('Y-m-d'),
            'inspection_expiry' => $this->inspection_expiry?->format('Y-m-d'),
            'inspection_certificate' => $this->inspection_certificate,
            'mileage' => $this->mileage,
            'condition_rating' => $this->condition_rating,
            'last_maintenance_date' => $this->last_maintenance_date?->format('Y-m-d'),
            'next_maintenance_due' => $this->next_maintenance_due?->format('Y-m-d'),
            'photos' => $this->photos,
            'features' => $this->features,
            'notes' => $this->notes,
            'created_by' => $this->created_by,
            'creator' => $this->whenLoaded('creator', function () {
                return [
                    'id' => $this->creator->id,
                    'name' => $this->creator->name,
                    'email' => $this->creator->email,
                ];
            }),
            'updated_by' => $this->updated_by,
            'updater' => $this->whenLoaded('updater', function () {
                return [
                    'id' => $this->updater->id,
                    'name' => $this->updater->name,
                    'email' => $this->updater->email,
                ];
            }),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
