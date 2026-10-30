<?php

namespace App\Services\Trip;

use App\Enums\TripOffer\Status;
use App\Events\Trip\TripOfferCreated;
use App\Events\Trip\TripOfferRejected;
use App\Exceptions\Trip\OfferNotFoundException;
use App\Exceptions\Trip\OfferStateException;
use App\Models\Driver;
use App\Enums\Trip\FareType;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;

class TripOfferService
{
    /**
     * Check if a user can view offers for a trip.
     *
     * Only trip owner, accepted driver, or super admin can view offers.
     *
     * @param  Trip  $trip  The trip to check access for
     * @param  User  $user  The user requesting access
     * @return bool True if user can view offers, false otherwise
     */
    public function canUserViewOffers(Trip $trip, User $user): bool
    {
        // SuperAdmins can see all offers
        if ($user->isSuperAdmin()) {
            return true;
        }

        // Trip owner can see offers
        if ($trip->user_id === $user->id) {
            return true;
        }

        // Accepted driver can see offers (single or split)
        if ($user->isDriver()) {
            $driverId = $user->driver?->id;
            if ($trip->accepted_driver_id === $driverId) {
                return true;
            }
            // For split trips: driver with assigned segment can see offers
            if ($trip->isSplit() && $driverId && $trip->segments()->where('driver_id', $driverId)->exists()) {
                return true;
            }
        }

        return false;
    }

    /**
     * Get all offers for a trip.
     */
    public function getOffersForTrip(Trip $trip): Collection
    {
        return $trip->offers()
            ->with(['driver.user', 'vehicle', 'trip'])
            ->latest()
            ->get();
    }

    /**
     * Get a single offer by ID with relationships.
     *
     * @throws OfferNotFoundException
     */
    public function getById(int $id): TripOffer
    {
        $offer = TripOffer::with(['driver.user', 'vehicle', 'trip'])
            ->find($id);

        if (! $offer) {
            throw new OfferNotFoundException('Offer not found.');
        }

        return $offer;
    }

    /**
     * Create a new offer.
     *
     * Creates a new trip offer within a database transaction. Ensures driver doesn't already
     * have a pending offer for this trip.
     *
     * @param  Trip  $trip  The trip to create an offer for
     * @param  Driver  $driver  The driver making the offer
     * @param  array<string, mixed>  $data  Offer data including vehicle_id, offered_price, notes
     * @return TripOffer The created offer with relationships loaded
     *
     * @throws OfferStateException If driver already has a pending offer for this trip
     */
    public function create(Trip $trip, Driver $driver, array $data): TripOffer
    {
        if (! $trip->allows_offers) {
            throw new OfferStateException('This trip has a fixed price. Drivers must accept directly at the trip price instead of making offers.');
        }

        if ($trip->organization_id !== null) {
            throw new OfferStateException(trans('messages.trip_company_no_offers'));
        }

        if (! $driver->maySeeConsumerTrips()) {
            throw new OfferStateException(trans('messages.driver_consumer_trips_disabled'));
        }

        if (! $trip->driverMatchesExclusiveWindow($driver)) {
            throw new OfferStateException(trans('messages.trip_exclusive_window_denied'));
        }

        return DB::transaction(function () use ($trip, $driver, $data) {
            // Check if driver already has a pending offer for this trip
            $existingOffer = TripOffer::where('trip_id', $trip->id)
                ->where('driver_id', $driver->id)
                ->pending()
                ->first();

            if ($existingOffer) {
                throw new OfferStateException('You already have a pending offer for this trip. Update or withdraw it first.');
            }

            // For split trips: driver cannot have more than one accepted offer (one slot per driver)
            if ($trip->isSplit()) {
                $driverAlreadyAccepted = $trip->segments()
                    ->where('driver_id', $driver->id)
                    ->exists();
                if ($driverAlreadyAccepted) {
                    throw new OfferStateException('You already have an accepted offer for this trip.');
                }
            }

            $fareType = match (true) {
                ($data['fare_type'] ?? null) instanceof FareType => $data['fare_type'],
                isset($data['fare_type']) => FareType::from($data['fare_type']),
                default => FareType::OneWay,
            };

            if (! $trip->fareTypeAllowedForOffer($fareType)) {
                throw new OfferStateException(trans('messages.trip_offer_fare_type_invalid'));
            }

            $offer = TripOffer::create([
                'trip_id' => $trip->id,
                'driver_id' => $driver->id,
                'vehicle_id' => $data['vehicle_id'],
                'offered_price' => $data['offered_price'],
                'fare_type' => $fareType,
                'notes' => $data['notes'] ?? null,
                'accommodation_paid_by' => $data['accommodation_paid_by'] ?? null,
                'accommodation_amount' => $data['accommodation_amount'] ?? null,
                'tips_paid_by' => $data['tips_paid_by'] ?? null,
                'tips_amount' => $data['tips_amount'] ?? null,
                'road_expenses_paid_by' => $data['road_expenses_paid_by'] ?? null,
                'road_expenses_amount' => $data['road_expenses_amount'] ?? null,
                'deposit_paid_by' => $data['deposit_paid_by'] ?? null,
                'deposit_amount' => $data['deposit_amount'] ?? null,
                'status' => Status::Pending,
            ]);

            $offer->load(['driver.user', 'vehicle', 'trip']);

            // Dispatch TripOfferCreated event
            Event::dispatch(new TripOfferCreated($trip, $offer, $driver->user));

            return $offer;
        });
    }

    /**
     * Whether the offer matches the owner's list price for the chosen fare tier (per-slot for split trips).
     */
    public function isApproval(Trip $trip, TripOffer $offer): bool
    {
        $fare = $offer->fare_type ?? FareType::OneWay;
        if (! $trip->fareTypeAllowedForOffer($fare)) {
            return false;
        }

        $expected = $trip->listPriceForDriverOffer($fare);

        return round((float) $offer->offered_price, 2) === round($expected, 2);
    }

    /**
     * Update an existing offer.
     *
     * Updates offer data within a database transaction and reloads relationships.
     * Should only be called for pending offers.
     *
     * @param  TripOffer  $offer  The offer to update
     * @param  array<string, mixed>  $data  Updated offer data (offered_price, notes)
     * @return TripOffer The updated offer with relationships loaded
     */
    public function update(TripOffer $offer, array $data): TripOffer
    {
        return DB::transaction(function () use ($offer, $data) {
            if (array_key_exists('fare_type', $data)) {
                if ($data['fare_type'] === null) {
                    unset($data['fare_type']);
                } else {
                    $fare = $data['fare_type'] instanceof FareType
                        ? $data['fare_type']
                        : FareType::from($data['fare_type']);
                    if (! $offer->trip->fareTypeAllowedForOffer($fare)) {
                        throw new OfferStateException(trans('messages.trip_offer_fare_type_invalid'));
                    }
                    $data['fare_type'] = $fare;
                }
            }

            $offer->update($data);

            return $offer->load(['driver.user', 'vehicle', 'trip']);
        });
    }

    /**
     * Withdraw an offer.
     *
     * @param  TripOffer  $offer  The offer to withdraw
     * @param  User|null  $user  The user withdrawing the offer (optional, defaults to driver)
     * @return bool True if withdrawal was successful
     *
     * @throws OfferStateException
     */
    public function withdraw(TripOffer $offer, ?User $user = null): bool
    {
        if (! $offer->withdraw()) {
            throw new OfferStateException('Unable to withdraw offer. Only pending offers can be withdrawn.');
        }

        $offer->load(['driver.user', 'trip']);

        // Dispatch TripOfferRejected event (withdrawal is a form of rejection)
        $user = $user ?? $offer->driver->user;
        Event::dispatch(new TripOfferRejected($offer->trip, $offer, $user, 'withdrawn'));

        return true;
    }

    /**
     * Verify offer belongs to trip.
     *
     * Checks if an offer is associated with a specific trip.
     *
     * @param  TripOffer  $offer  The offer to check
     * @param  Trip  $trip  The trip to verify against
     * @return bool True if offer belongs to trip, false otherwise
     */
    public function belongsToTrip(TripOffer $offer, Trip $trip): bool
    {
        return $offer->trip_id === $trip->id;
    }

    /**
     * Verify offer belongs to driver.
     *
     * Checks if an offer was made by a specific driver.
     *
     * @param  TripOffer  $offer  The offer to check
     * @param  Driver  $driver  The driver to verify against
     * @return bool True if offer belongs to driver, false otherwise
     */
    public function belongsToDriver(TripOffer $offer, Driver $driver): bool
    {
        return $offer->driver_id === $driver->id;
    }
}
