<?php

namespace App\Http\Resources\Vehicle;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Resource for composite vehicles (head + trailer combination).
 * 
 * Returns vehicles in the format:
 * - Basic vehicle information (driver_id, make, color, vehicle_type_id)
 * - Head vehicle information
 * - Trailer vehicle information
 */
class CompositeVehicleResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $head = $this->resource;
        
        // Ensure required relationships are loaded
        if (!$head->relationLoaded('trailers')) {
            $head->load('trailers');
        }
        if (!$head->relationLoaded('driver')) {
            $head->load('driver');
        }
        if (!$head->relationLoaded('vehicleType')) {
            $head->load('vehicleType');
        }
        
        $trailer = $head->trailers->first() ?? null;

        // Generate display name
        $displayName = $head->make . ' ' . $head->model . ' (رأس + مقطورة)';

        // Head vehicle information with vehicle_type nested
        $headInfo = [
            'id' => $head->id,
            'driver_id' => $head->driver_id,
            'make' => $head->make,
            'model' => $head->model,
            'year' => $head->year,
            'color' => $head->color,
            'license_plate' => $head->license_plate,
            'vin' => $head->vin,
            'chassis_number' => $head->chassis_number,
            'engine_number' => $head->engine_number,
            'part_type' => $head->part_type?->value,
            'head_id' => $head->head_id,
            'vehicle_type' => $head->relationLoaded('vehicleType') && $head->vehicleType ? [
                'id' => $head->vehicleType->id,
                'name' => $head->vehicleType->name,
                'name_ar' => $head->vehicleType->name_ar,
            ] : null,
            'fuel_type' => $head->fuel_type,
            'transmission' => $head->transmission,
            'doors' => $head->doors,
            'seats' => $head->seats,
            'number_of_axles' => $head->number_of_axles,
            'max_load' => $head->max_load,
            'length' => $head->length,
            'is_primary' => $head->is_primary,
            'status' => $head->status?->value,
            'verification_status' => $head->verification_status?->value,
            'verification_date' => $head->verification_date?->toIso8601String(),
            'verified_by' => $head->verified_by,
            'verifier' => $this->whenLoaded('verifier', function () use ($head) {
                return $head->verifier ? [
                    'id' => $head->verifier->id,
                    'name' => $head->verifier->name,
                    'email' => $head->verifier->email,
                ] : null;
            }),
            'verification_notes' => $head->verification_notes,
            'registration_number' => $head->registration_number,
            'registration_expiry' => $head->registration_expiry?->toIso8601String(),
            'registration_state' => $head->registration_state,
            'insurance_provider' => $head->insurance_provider,
            'insurance_policy_number' => $head->insurance_policy_number,
            'insurance_expiry' => $head->insurance_expiry?->toIso8601String(),
            'inspection_date' => $head->inspection_date?->toIso8601String(),
            'inspection_expiry' => $head->inspection_expiry?->toIso8601String(),
            'inspection_certificate' => $head->inspection_certificate,
            'mileage' => $head->mileage,
            'condition_rating' => $head->condition_rating,
            'last_maintenance_date' => $head->last_maintenance_date?->toIso8601String(),
            'next_maintenance_due' => $head->next_maintenance_due?->toIso8601String(),
            'photos' => $head->photos,
            'features' => $head->features,
            'notes' => $head->notes,
            'created_by' => $head->created_by,
            'creator' => $this->whenLoaded('creator', function () use ($head) {
                return $head->creator ? [
                    'id' => $head->creator->id,
                    'name' => $head->creator->name,
                    'email' => $head->creator->email,
                ] : null;
            }),
            'updated_by' => $head->updated_by,
            'updater' => $this->whenLoaded('updater', function () use ($head) {
                return $head->updater ? [
                    'id' => $head->updater->id,
                    'name' => $head->updater->name,
                    'email' => $head->updater->email,
                ] : null;
            }),
            'created_at' => $head->created_at?->toIso8601String(),
            'updated_at' => $head->updated_at?->toIso8601String(),
        ];

        // Trailer vehicle information with vehicle_type nested (if exists)
        $trailerInfo = null;
        if ($trailer) {
            // Ensure trailer relationships are loaded
            if (!$trailer->relationLoaded('vehicleType')) {
                $trailer->load('vehicleType');
            }
            if (!$trailer->relationLoaded('verifier')) {
                $trailer->load('verifier');
            }
            if (!$trailer->relationLoaded('creator')) {
                $trailer->load('creator');
            }
            if (!$trailer->relationLoaded('updater')) {
                $trailer->load('updater');
            }
            
            $trailerInfo = [
                'id' => $trailer->id,
                'driver_id' => $trailer->driver_id,
                'make' => $trailer->make,
                'model' => $trailer->model,
                'year' => $trailer->year,
                'color' => $trailer->color,
                'license_plate' => $trailer->license_plate,
                'vin' => $trailer->vin,
                'chassis_number' => $trailer->chassis_number,
                'engine_number' => $trailer->engine_number, // Should be null for trailers
                'part_type' => $trailer->part_type?->value,
                'head_id' => $trailer->head_id,
                'vehicle_type' => $trailer->relationLoaded('vehicleType') && $trailer->vehicleType ? [
                    'id' => $trailer->vehicleType->id,
                    'name' => $trailer->vehicleType->name,
                    'name_ar' => $trailer->vehicleType->name_ar,
                ] : null,
                'fuel_type' => $trailer->fuel_type,
                'transmission' => $trailer->transmission,
                'doors' => $trailer->doors,
                'seats' => $trailer->seats,
                'number_of_axles' => $trailer->number_of_axles,
                'max_load' => $trailer->max_load,
                'length' => $trailer->length,
                'is_primary' => $trailer->is_primary,
                'status' => $trailer->status?->value,
                'verification_status' => $trailer->verification_status?->value,
                'verification_date' => $trailer->verification_date?->toIso8601String(),
                'verified_by' => $trailer->verified_by,
                'verifier' => $trailer->relationLoaded('verifier') && $trailer->verifier ? [
                    'id' => $trailer->verifier->id,
                    'name' => $trailer->verifier->name,
                    'email' => $trailer->verifier->email,
                ] : null,
                'verification_notes' => $trailer->verification_notes,
                'registration_number' => $trailer->registration_number,
                'registration_expiry' => $trailer->registration_expiry?->toIso8601String(),
                'registration_state' => $trailer->registration_state,
                'insurance_provider' => $trailer->insurance_provider,
                'insurance_policy_number' => $trailer->insurance_policy_number,
                'insurance_expiry' => $trailer->insurance_expiry?->toIso8601String(),
                'inspection_date' => $trailer->inspection_date?->toIso8601String(),
                'inspection_expiry' => $trailer->inspection_expiry?->toIso8601String(),
                'inspection_certificate' => $trailer->inspection_certificate,
                'mileage' => $trailer->mileage,
                'condition_rating' => $trailer->condition_rating,
                'last_maintenance_date' => $trailer->last_maintenance_date?->toIso8601String(),
                'next_maintenance_due' => $trailer->next_maintenance_due?->toIso8601String(),
                'photos' => $trailer->photos,
                'features' => $trailer->features,
                'notes' => $trailer->notes,
                'created_by' => $trailer->created_by,
                'creator' => $trailer->relationLoaded('creator') && $trailer->creator ? [
                    'id' => $trailer->creator->id,
                    'name' => $trailer->creator->name,
                    'email' => $trailer->creator->email,
                ] : null,
                'updated_by' => $trailer->updated_by,
                'updater' => $trailer->relationLoaded('updater') && $trailer->updater ? [
                    'id' => $trailer->updater->id,
                    'name' => $trailer->updater->name,
                    'email' => $trailer->updater->email,
                ] : null,
                'created_at' => $trailer->created_at?->toIso8601String(),
                'updated_at' => $trailer->updated_at?->toIso8601String(),
            ];
        }

        // Driver information
        $driverInfo = null;
        if ($head->relationLoaded('driver') && $head->driver) {
            // Ensure driver's user relation is loaded
            if (!$head->driver->relationLoaded('user')) {
                $head->driver->load('user');
            }
            $driverInfo = [
                'id' => $head->driver->id,
                'name' => $head->driver->user->name ?? null,
                'email' => $head->driver->user->email ?? null,
            ];
        }

        return [
            'vehicle_type' => 'composite',
            'make' => $head->make,
            'model' => $head->model,
            'year' => $head->year,
            'color' => $head->color,
            'vehicle_type_id' => $head->vehicle_type_id,
            'organization_id' => $head->relationLoaded('driver') && $head->driver ? $head->driver->organization_id : null,
            'display_name' => $displayName,
            'driver' => $driverInfo,
            'head' => $headInfo,
            'trailer' => $trailerInfo,
        ];
    }
}
