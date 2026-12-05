<?php

namespace App\Http\Resources\Trip;

use App\Http\Resources\User\UserResource;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TripOfferResource extends JsonResource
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
            'offered_price' => $this->offered_price,
            'fare_type' => $this->fare_type instanceof \App\Enums\Trip\FareType ? $this->fare_type->value : $this->fare_type,
            'notes' => $this->notes,
            'accommodation' => $this->when($this->accommodation_paid_by || $this->accommodation_amount, fn () => [
                'paid_by' => $this->accommodation_paid_by,
                'amount' => $this->accommodation_amount,
            ]),
            'tips' => $this->when($this->tips_paid_by || $this->tips_amount, fn () => [
                'paid_by' => $this->tips_paid_by,
                'amount' => $this->tips_amount,
            ]),
            'road_expenses' => $this->when($this->road_expenses_paid_by || $this->road_expenses_amount, fn () => [
                'paid_by' => $this->road_expenses_paid_by,
                'amount' => $this->road_expenses_amount,
            ]),
            'deposit' => $this->when($this->deposit_paid_by || $this->deposit_amount, fn () => [
                'paid_by' => $this->deposit_paid_by,
                'amount' => $this->deposit_amount,
            ]),
            'status' => $this->status->value,
            'driver' => $this->whenLoaded('driver', function () {
                return [
                    'id' => $this->driver->id,
                    'user' => new UserResource($this->driver->user),
                    'rating' => $this->driver->rating,
                    'total_rides' => $this->driver->total_rides,
                ];
            }),
            'vehicle' => $this->whenLoaded('vehicle', function () {
                return [
                    'id' => $this->vehicle->id,
                    'make' => $this->vehicle->make,
                    'model' => $this->vehicle->model,
                    'year' => $this->vehicle->year,
                    'vehicle_type' => $this->vehicle->relationLoaded('vehicleType')
                        ? [
                            'id' => $this->vehicle->vehicleType->id,
                            'name' => $this->vehicle->vehicleType->name,
                            'name_ar' => $this->vehicle->vehicleType->name_ar,
                        ]
                        : $this->vehicle->vehicle_type_id,
                    'color' => $this->vehicle->color,
                    'license_plate' => $this->vehicle->license_plate,
                ];
            }),
            'trip' => $this->whenLoaded('trip', function () {
                return [
                    'id' => $this->trip->id,
                    'pickup_address' => $this->trip->pickup_address,
                    'destination_address' => $this->trip->destination_address,
                    'vehicle_type' => $this->trip->relationLoaded('vehicleType')
                        ? [
                            'id' => $this->trip->vehicleType->id,
                            'name' => $this->trip->vehicleType->name,
                            'name_ar' => $this->trip->vehicleType->name_ar,
                        ]
                        : $this->trip->vehicle_type_id,
                    'base_price' => $this->trip->base_price,
                    'scheduled_at' => $this->trip->scheduled_at?->toIso8601String(),
                ];
            }),
            'accepted_at' => $this->accepted_at?->toIso8601String(),
            'rejected_at' => $this->rejected_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
