<?php

namespace App\Http\Resources\Trip;

use App\Http\Resources\User\UserResource;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TripSegmentResource extends JsonResource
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
            'trip_id' => $this->trip_id,
            'slot_index' => $this->slot_index,
            'status' => $this->status instanceof \App\Enums\TripSegment\Status ? $this->status->value : $this->status,
            'driver' => $this->whenLoaded('driver', function () {
                return [
                    'id' => $this->driver->id,
                    'user' => $this->driver->relationLoaded('user')
                        ? new UserResource($this->driver->user)
                        : null,
                ];
            }),
            'vehicle' => $this->whenLoaded('vehicle', function () {
                return [
                    'id' => $this->vehicle->id,
                    'make' => $this->vehicle->make,
                    'model' => $this->vehicle->model,
                    'year' => $this->vehicle->year,
                    'license_plate' => $this->vehicle->license_plate,
                    'vehicle_type' => $this->vehicle->relationLoaded('vehicleType')
                        ? [
                            'id' => $this->vehicle->vehicleType->id,
                            'name' => $this->vehicle->vehicleType->name,
                        ]
                        : $this->vehicle->vehicle_type_id,
                ];
            }),
            'trip_offer' => $this->whenLoaded('tripOffer', function () {
                return [
                    'id' => $this->tripOffer->id,
                    'offered_price' => $this->tripOffer->offered_price,
                ];
            }),
            'started_at' => $this->started_at?->toIso8601String(),
            'completed_at' => $this->completed_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
