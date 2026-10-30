<?php

namespace App\Http\Resources\Trip;

use App\Enums\Trip\FareType;
use App\Http\Resources\User\UserResource;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TripResource extends JsonResource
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
        $isAcceptedDriver = $user && $user->isDriver() && (
            $this->accepted_driver_id === $user->driver?->id
            || ($this->isSplit() && $user->driver?->id && $this->relationLoaded('segments') && $this->segments->contains('driver_id', $user->driver->id))
        );
        $isSuperAdmin = $user && $user->isSuperAdmin();

        return [
            'id' => $this->id,
            'trip_title' => $this->trip_title,
            'status' => $this->status instanceof \App\Enums\Trip\Status ? $this->status->value : $this->status,
            'pickup_address' => $this->pickup_address,
            'pickup_lat' => $this->pickup_lat,
            'pickup_lng' => $this->pickup_lng,
            'pickup_date' => $this->pickup_date?->toIso8601String(),
            'destination_address' => $this->destination_address,
            'destination_lat' => $this->destination_lat,
            'destination_lng' => $this->destination_lng,
            'destination_date' => $this->destination_date?->toIso8601String(),
            'vehicle_type' => $this->whenLoaded('vehicleType', function () {
                return [
                    'id' => $this->vehicleType->id,
                    'name' => $this->vehicleType->name,
                    'name_ar' => $this->vehicleType->name_ar,
                ];
            }) ?? $this->vehicle_type_id,
            'base_price' => $this->base_price,
            'route_mode' => $this->route_mode instanceof \App\Enums\Trip\RouteMode ? $this->route_mode->value : $this->route_mode,
            'round_trip_price' => $this->round_trip_price,
            'selected_fare_type' => $this->selected_fare_type instanceof \App\Enums\Trip\FareType ? $this->selected_fare_type->value : $this->selected_fare_type,
            'final_price' => $this->final_price,
            // Single number clients should bind to (final_price is often null until settled)
            'price' => $this->resolveDisplayPrice($request),
            'payment_status' => $this->payment_status instanceof \App\Enums\Payment\Status ? $this->payment_status->value : $this->payment_status,
            'scheduled_at' => $this->scheduled_at?->toIso8601String(),
            'description' => $this->description,
            'notes' => $this->notes,
            'weight' => $this->weight,
            'material' => $this->material,
            'weight_unit_id' => $this->weight_unit_id,
            'weight_unit' => $this->whenLoaded('weightUnit', fn () => [
                'id' => $this->weightUnit->id,
                'code' => $this->weightUnit->code,
                'name' => $this->weightUnit->name_en,
                'name_ar' => $this->weightUnit->name_ar,
                'symbol' => $this->weightUnit->symbol,
            ]),
            'total_weight' => $this->total_weight,
            'slot_capacity' => $this->slot_capacity,
            'required_slots' => $this->required_slots,
            'trip_type' => $this->trip_type instanceof \App\Enums\Trip\Type ? $this->trip_type->value : $this->trip_type,
            'pricing_type' => $this->pricing_type ?? 'fixed',
            'price_per_unit' => $this->price_per_unit,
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
            'segments' => $this->when($this->isSplit() && $this->relationLoaded('segments'), function () {
                return TripSegmentResource::collection($this->segments);
            }),
            'user' => new UserResource($this->whenLoaded('user')),
            // Note: acceptedDriver.user and acceptedVehicle relationships must be eager loaded
            // by the service layer to avoid N+1 queries. See TripService methods.
            'accepted_driver' => $this->whenLoaded('acceptedDriver', function () {
                return [
                    'id' => $this->acceptedDriver->id,
                    'user' => $this->acceptedDriver->relationLoaded('user')
                        ? new UserResource($this->acceptedDriver->user)
                        : null,
                ];
            }),
            'accepted_vehicle' => $this->whenLoaded('acceptedVehicle', function () {
                return [
                    'id' => $this->acceptedVehicle->id,
                    'make' => $this->acceptedVehicle->make,
                    'model' => $this->acceptedVehicle->model,
                    'year' => $this->acceptedVehicle->year,
                    'color' => $this->acceptedVehicle->color,
                    'license_plate' => $this->acceptedVehicle->license_plate,
                    'vehicle_type' => $this->acceptedVehicle->relationLoaded('vehicleType')
                        ? [
                            'id' => $this->acceptedVehicle->vehicleType->id,
                            'name' => $this->acceptedVehicle->vehicleType->name,
                            'name_ar' => $this->acceptedVehicle->vehicleType->name_ar,
                        ]
                        : $this->acceptedVehicle->vehicle_type_id,
                ];
            }),
            'offers' => $this->when($isOwner || $isAcceptedDriver || $isSuperAdmin, function () {
                return TripOfferResource::collection($this->whenLoaded('offers'));
            }),
            'accepted_at' => $this->accepted_at?->toIso8601String(),
            'started_at' => $this->started_at?->toIso8601String(),
            'completed_at' => $this->completed_at?->toIso8601String(),
            'cancelled_at' => $this->cancelled_at?->toIso8601String(),
            'cancellation_reason' => $this->cancellation_reason,
            'photos' => $this->whenLoaded('photos', function () {
                return $this->photos->map(function ($photo) {
                    return [
                        'id' => $photo->id,
                        'photo_type' => $photo->photo_type,
                        'photo_url' => \App\Helpers\ImageUrlHelper::normalize($photo->photo_path),
                        'description' => $photo->description,
                        'uploaded_at' => $photo->uploaded_at->toIso8601String(),
                    ];
                });
            }),
            'exclusive_driver_ids' => $this->exclusive_driver_ids,
            'exclusive_duration_minutes' => $this->exclusive_duration_minutes,
            'exclusive_until' => $this->exclusive_until?->toIso8601String(),
            'is_exclusive_window_active' => $this->isExclusiveWindowActive(),
            // Drivers' company tab always uses accept-direct; hide "offers" mode for org trips in API shape
            'allows_offers' => $this->organization_id !== null ? false : ($this->allows_offers ?? true),
            'is_company_trip' => (bool) $this->organization_id,
            'organization_id' => $this->organization_id,
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }

    /**
     * Amount to show in trip details when the app expects one "price" field.
     * Uses final_price when set; otherwise list logic (per-slot for split + driver viewing pending).
     */
    protected function resolveDisplayPrice(Request $request): float
    {
        $trip = $this->resource;
        $final = $trip->final_price !== null ? (float) $trip->final_price : 0.0;
        if ($final > 0) {
            return round($final, 2);
        }

        $user = $request->user();
        $asDriver = $user instanceof User && $user->isDriver() && $trip->isPending();

        if ($asDriver && $trip->isSplit()) {
            return round($trip->listPriceForDriverOffer(FareType::OneWay), 2);
        }

        return round((float) ($trip->base_price ?? 0), 2);
    }
}
