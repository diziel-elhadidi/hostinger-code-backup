<?php

namespace App\Services\Trip;

use App\Events\Trip\TripAccepted;
use App\Events\Trip\TripCancelled;
use App\Events\Trip\TripCompleted;
use App\Events\Trip\TripCreated;
use App\Events\Trip\TripOfferAccepted;
use App\Events\Trip\TripOfferRejected;
use App\Events\Trip\TripStarted;
use App\Events\Trip\TripUpdated;
use App\Exceptions\Trip\OfferNotFoundException;
use App\Exceptions\Trip\TripNotFoundException;
use App\Exceptions\Trip\TripStateException;
use App\Enums\Trip\FareType;
use App\Enums\Trip\Type as TripType;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\TripSegment;
use App\Models\User;
use App\Services\Payment\TransactionService;
use App\Traits\AppliesFilters;
use App\Traits\HandlesPagination;
use App\Traits\HasCacheKeys;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;

class TripService
{
    use AppliesFilters;
    use HandlesPagination;
    use HasCacheKeys;

    public function __construct(
        private readonly TransactionService $transactionService
    ) {}

    /**
     * Get trips for a user based on their role.
     *
     * Users see their own trips (filtered by user_id),
     * drivers see trips where they are the accepted driver (filtered by accepted_driver_id),
     * and SuperAdmins see all trips.
     *
     * @param  User  $user  The user requesting trips
     * @param  int|null  $perPage  Number of trips per page (default: 15)
     * @return LengthAwarePaginator Paginated trips collection
     */
    public function getTripsForUser(User $user, ?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        if ($user->isUser()) {
            // Users see their own trips (filtered by user_id)
            return Trip::where('user_id', $user->id)
                ->with(['user', 'acceptedDriver.user', 'acceptedVehicle.vehicleType', 'vehicleType', 'weightUnit', 'segments.driver.user', 'segments.vehicle.vehicleType', 'offers.driver.user', 'offers.vehicle.vehicleType', 'photos'])
                ->latest()
                ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
        } elseif ($user->isDriver()) {
            // Drivers see trips where they are the accepted driver (filtered by accepted_driver_id)
            $driver = $user->driver;

            if (! $driver) {
                return Trip::query()->whereRaw('1 = 0')->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
            }

            return Trip::where(function ($q) use ($driver) {
                $q->where('accepted_driver_id', $driver->id)
                    ->orWhereHas('segments', fn ($sq) => $sq->where('driver_id', $driver->id));
            })
                ->with(['user', 'acceptedDriver.user', 'acceptedVehicle.vehicleType', 'vehicleType', 'weightUnit', 'segments.driver.user', 'segments.vehicle.vehicleType', 'offers.driver.user', 'offers.vehicle.vehicleType', 'photos'])
                ->latest()
                ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
        } elseif ($user->isOrganizationStaff()) {
            // Company trips plus B2C trips accepted by (or split-assigned to) org drivers
            return Trip::forOrganizationStaff((int) $user->organization_id)
                ->with(['user', 'acceptedDriver.user', 'acceptedVehicle.vehicleType', 'vehicleType', 'weightUnit', 'segments.driver.user', 'segments.vehicle.vehicleType', 'offers.driver.user', 'offers.vehicle.vehicleType', 'photos'])
                ->latest()
                ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
        } else {
            // SuperAdmin sees all trips with filtering support
            $query = Trip::with(['user', 'acceptedDriver.user', 'acceptedVehicle.vehicleType', 'vehicleType', 'weightUnit', 'segments.driver.user', 'segments.vehicle.vehicleType', 'offers.driver.user', 'offers.vehicle.vehicleType', 'photos']);

            // Apply filters for SuperAdmin
            $this->applyFilters($query);

            return $query->latest()
                ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
        }
    }

    /**
     * Get available trips for a driver based on their vehicle types.
     *
     * Returns trips that match any of the driver's vehicle types, with optional status filtering.
     * Omits trips this driver already accepted (accepted_driver_id) or already has a split segment for.
     *
     * @param  Driver  $driver  The driver requesting trips
     * @param  string|null  $status  Optional trip status filter (pending, accepted, started, completed, cancelled)
     * @param  int|null  $perPage  Number of trips per page (default: 15)
     * @return LengthAwarePaginator Paginated trips collection
     */
    public function getAvailableTripsForDriver(Driver $driver, ?array $statuses = null, ?int $perPage = null, bool $companyOnly = false): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        // Fleet-only: hide B2C "regular" tab when organization disabled consumer trips for this driver
        if (! $companyOnly && ! $driver->maySeeConsumerTrips()) {
            return Trip::query()->whereRaw('1 = 0')->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
        }

        // Get vehicle type IDs from cache or database (only verified and active vehicles)
        $cacheKey = $this->driverVehicleTypesKey($driver->id);
        $vehicleTypeIds = Cache::remember($cacheKey, now()->addHour(), function () use ($driver) {
            return $driver->vehicles()
                ->verified() // Only consider verified vehicles
                ->active() // Only consider active vehicles
                ->pluck('vehicle_type_id')
                ->unique() // Remove duplicates
                ->values() // Re-index array
                ->toArray();
        });

        // If driver has no vehicles, return empty result
        if (empty($vehicleTypeIds)) {
            return Trip::query()->whereRaw('1 = 0')->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
        }

        // Use the new scope for multiple vehicle types
        $query = Trip::forVehicleTypes($vehicleTypeIds)
            ->with(['user', 'acceptedDriver.user', 'acceptedVehicle.vehicleType', 'vehicleType', 'weightUnit', 'photos', 'offers' => function ($query) use ($driver) {
                $query->where('driver_id', $driver->id)
                    ->with(['driver.user', 'vehicle.vehicleType']);
            }]);

        // Exclusive window: while exclusive_until is future and list is non-empty, only listed drivers
        $query->where(function ($q) use ($driver) {
            $q->where(function ($open) {
                $open->whereNull('exclusive_until')
                    ->orWhere('exclusive_until', '<=', now());
            })->orWhere(function ($inWindow) use ($driver) {
                $inWindow->where('exclusive_until', '>', now())
                    ->where(function ($inner) use ($driver) {
                        $inner->whereNull('exclusive_driver_ids')
                            ->orWhereRaw('JSON_LENGTH(COALESCE(exclusive_driver_ids, \'[]\')) = 0')
                            ->orWhereJsonContains('exclusive_driver_ids', (int) $driver->id);
                    });
            });
        });

        // Exclude or include company trips
        if ($companyOnly) {
            $query->whereNotNull('organization_id'); // رحلات الشركات فقط
        } else {
            $query->whereNull('organization_id'); // الرحلات العادية: بدون رحلات الشركات
        }

        // Already accepted by this driver (single trip) or already assigned a split slot — hide from "available"
        $query->where(function ($q) use ($driver) {
            $q->whereNull('accepted_driver_id')
                ->orWhere('accepted_driver_id', '<>', $driver->id);
        });
        $query->whereDoesntHave('segments', function ($sq) use ($driver) {
            $sq->where('driver_id', $driver->id);
        });

        // Apply status filter if provided
        if ($statuses !== null && ! empty($statuses)) {
            $query->status($statuses);
        } else {
            // Default to pending trips if no status specified
            $query->pending();
        }

        return $query->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Check if a user can view a specific trip.
     *
     * Users can see their own trips.
     * Drivers can see trips they've accepted or trips that match their vehicle types.
     * SuperAdmins can see all trips.
     *
     * @param  Trip  $trip  The trip to check access for
     * @param  User  $user  The user requesting access
     * @return bool True if user can view the trip, false otherwise
     */
    public function canUserViewTrip(Trip $trip, User $user): bool
    {
        // SuperAdmins can see all trips
        if ($user->isSuperAdmin()) {
            return true;
        }

        // Tenant/org dashboard: company trips and trips involving org drivers
        if ($user->isOrganizationStaff()
            && $trip->isVisibleToOrganization((int) $user->organization_id)) {
            return true;
        }

        // Users can see their own trips
        if ($user->isUser() && $trip->user_id === $user->id) {
            return true;
        }

        // Drivers can see trips they've accepted (single or split)
        if ($user->isDriver()) {
            $driverId = $user->driver?->id;
            if ($trip->accepted_driver_id === $driverId) {
                return true;
            }
            // For split trips: driver with assigned segment can view
            if ($trip->isSplit() && $driverId && $trip->segments()->where('driver_id', $driverId)->exists()) {
                return true;
            }
        }

        // Drivers can see pending trips that match their vehicle types
        if ($user->isDriver() && $trip->isPending()) {
            $driver = $user->driver;
            if (! $driver) {
                return false;
            }

            if ($trip->organization_id === null && ! $driver->maySeeConsumerTrips()) {
                return false;
            }

            if (! $trip->driverMatchesExclusiveWindow($driver)) {
                return false;
            }

            // Check if driver has a vehicle matching the trip's vehicle type
            $cacheKey = $this->driverVehicleTypesKey($driver->id);
            $vehicleTypeIds = Cache::remember($cacheKey, now()->addHour(), function () use ($driver) {
                return $driver->vehicles()
                    ->pluck('vehicle_type_id')
                    ->unique()
                    ->values()
                    ->toArray();
            });

            return in_array($trip->vehicle_type_id, $vehicleTypeIds, true);
        }

        return false;
    }

    /**
     * Get a single trip by ID with relationships.
     *
     * @throws TripNotFoundException
     */
    public function getById(int $id): Trip
    {
        $cacheKey = $this->tripFullKey($id);

        $trip = Cache::remember($cacheKey, now()->addMinutes(5), function () use ($id) {
            return Trip::with(['user', 'acceptedDriver.user', 'acceptedVehicle.vehicleType', 'vehicleType', 'weightUnit', 'segments.driver.user', 'segments.vehicle.vehicleType', 'offers.driver.user', 'offers.vehicle.vehicleType', 'photos'])
                ->find($id);
        });

        if (! $trip) {
            throw new TripNotFoundException;
        }

        return $trip;
    }

    /**
     * Create a new trip.
     *
     * Creates a new trip within a database transaction to ensure data integrity.
     *
     * @param  array<string, mixed>  $data  Trip data including user_id, pickup/destination, vehicle_type, base_price, etc.
     * @return Trip The created trip with relationships loaded
     */
    public function create(array $data): Trip
    {
        return DB::transaction(function () use ($data) {
            $totalWeight = isset($data['total_weight']) ? (float) $data['total_weight'] : null;
            $requiredSlots = isset($data['required_slots']) ? (int) $data['required_slots'] : 1;
            $pricingType = $data['pricing_type'] ?? 'fixed';

            // Weight-based trips: slot_capacity = total_weight / required_slots (load per truck)
            if ($totalWeight !== null && $totalWeight > 0 && $requiredSlots > 0) {
                $slotCapacity = round($totalWeight / $requiredSlots, 2);
                $data['slot_capacity'] = $slotCapacity;
                $data['required_slots'] = $requiredSlots;
                $data['trip_type'] = $requiredSlots > 1 ? TripType::Split : TripType::Single;

                // Per-unit pricing (ناولون): base_price per truck = price_per_unit × slot_capacity
                if ($pricingType === 'per_unit' && isset($data['price_per_unit']) && $data['price_per_unit'] > 0) {
                    $data['base_price'] = round((float) $data['price_per_unit'] * $slotCapacity, 2);
                }
            } else {
                $requestedSlots = isset($data['required_slots']) ? (int) $data['required_slots'] : 1;
                // Organization fixed-price: allow required_slots without total_weight (e.g. 5 drivers)
                if (isset($data['allows_offers']) && $data['allows_offers'] === false && $requestedSlots > 1) {
                    $data['required_slots'] = $requestedSlots;
                    $data['slot_capacity'] = null;
                    $data['trip_type'] = TripType::Split;
                } else {
                    $data['required_slots'] = 1;
                    $data['slot_capacity'] = null;
                    $data['trip_type'] = TripType::Single;
                }
            }

            $data['pricing_type'] = $pricingType;
            if (! array_key_exists('allows_offers', $data)) {
                $data['allows_offers'] = ($data['organization_id'] ?? null) !== null ? false : true;
            }
            // Company trips: always fixed price / accept-direct (no driver bidding)
            if (($data['organization_id'] ?? null) !== null) {
                $data['allows_offers'] = false;
            }

            // Handle organization snapshot: exclusive_duration_minutes -> exclusive_until (persist minutes for API responses)
            $durationMinutes = $data['exclusive_duration_minutes'] ?? null;
            if ($durationMinutes !== null && (int) $durationMinutes > 0) {
                $data['exclusive_duration_minutes'] = (int) $durationMinutes;
                $data['exclusive_until'] = now()->addMinutes((int) $durationMinutes);
            } else {
                unset($data['exclusive_duration_minutes']);
            }

            $trip = Trip::create($data);
            $trip->load(['user', 'acceptedDriver.user', 'acceptedVehicle.vehicleType', 'vehicleType', 'offers', 'photos', 'segments']);

            // Clear cache
            $this->clearTripCache($trip->id, $trip->user_id, null);

            // Dispatch TripCreated event
            Event::dispatch(new TripCreated($trip, $trip->user));

            return $trip;
        });
    }

    /**
     * Update an existing trip.
     *
     * Updates trip data within a database transaction and reloads relationships.
     *
     * @param  Trip  $trip  The trip to update
     * @param  array<string, mixed>  $data  Updated trip data
     * @param  User|null  $user  The user performing the update (optional)
     * @return Trip The updated trip with relationships loaded
     */
    public function update(Trip $trip, array $data, ?User $user = null): Trip
    {
        return DB::transaction(function () use ($trip, $data, $user) {
            $totalWeight = isset($data['total_weight']) ? (float) $data['total_weight'] : $trip->total_weight;
            $requiredSlots = isset($data['required_slots']) ? (int) $data['required_slots'] : $trip->required_slots ?? 1;
            if ($totalWeight && $requiredSlots > 0) {
                $data['slot_capacity'] = round($totalWeight / $requiredSlots, 2);
                if (($data['pricing_type'] ?? $trip->pricing_type ?? 'fixed') === 'per_unit' && isset($data['price_per_unit']) && $data['price_per_unit'] > 0) {
                    $data['base_price'] = round((float) $data['price_per_unit'] * $data['slot_capacity'], 2);
                }
            }
            $originalData = $trip->getOriginal();
            $trip->update($data);
            $trip->load(['user', 'acceptedDriver.user', 'acceptedVehicle.vehicleType', 'vehicleType', 'offers', 'photos']);

            // Calculate changes
            $changes = [];
            foreach ($data as $key => $value) {
                if (isset($originalData[$key]) && $originalData[$key] != $value) {
                    $changes[$key] = [
                        'old' => $originalData[$key],
                        'new' => $value,
                    ];
                }
            }

            // Clear cache
            $this->clearTripCache($trip->id, $trip->user_id, $trip->accepted_driver_id);

            // Dispatch TripUpdated event
            $user = $user ?? $trip->user;
            Event::dispatch(new TripUpdated($trip, $user, $changes));

            return $trip;
        });
    }

    /**
     * Delete a trip.
     *
     * Permanently deletes a trip from the database within a transaction.
     *
     * @param  Trip  $trip  The trip to delete
     * @return bool True if deletion was successful
     */
    public function delete(Trip $trip): bool
    {
        return DB::transaction(function () use ($trip) {
            $tripId = $trip->id;
            $userId = $trip->user_id;
            $driverId = $trip->accepted_driver_id;

            $deleted = $trip->delete();

            // Clear cache after deletion
            if ($deleted) {
                $this->clearTripCache($tripId, $userId, $driverId);
            }

            return $deleted;
        });
    }

    /**
     * Accept an offer for a trip.
     *
     * @param  Trip  $trip  The trip to accept an offer for
     * @param  TripOffer  $offer  The offer to accept
     * @param  User|null  $user  The user accepting the offer (optional, defaults to trip owner)
     * @return Trip The updated trip with relationships loaded
     *
     * @throws TripStateException
     * @throws OfferNotFoundException
     */
    public function acceptOffer(Trip $trip, TripOffer $offer, ?User $user = null): Trip
    {
        if ($offer->trip_id !== $trip->id) {
            throw new OfferNotFoundException(trans('messages.offer_not_belong_trip'));
        }

        if ($trip->isSplit()) {
            if (! $trip->acceptOfferForSplit($offer)) {
                throw new TripStateException(trans('messages.unable_to_accept_offer'));
            }
        } else {
            if (! $trip->acceptOffer($offer)) {
                throw new TripStateException(trans('messages.unable_to_accept_offer'));
            }
        }

        $trip = $trip->fresh(['user', 'acceptedDriver.user', 'acceptedVehicle', 'offers.driver.user', 'offers.vehicle', 'segments.driver.user', 'segments.vehicle', 'primaryTransaction.coupon', 'photos']);

        // Get rejected offers (for single trips only - other offers that were automatically rejected)
        $rejectedOffers = $trip->offers()
            ->where('id', '!=', $offer->id)
            ->where('status', \App\Enums\TripOffer\Status::Rejected)
            ->with(['driver.user', 'trip'])
            ->get();

        // Create payment transaction when trip is accepted (single trips immediately, split trips when all slots filled)
        if ($trip->status->value === 'accepted' && ! $trip->primaryTransaction) {
            if (! $trip->isSplit()) {
                $trip->selected_fare_type = $offer->fare_type ?? FareType::OneWay;
            }

            if (! $trip->final_price) {
                if ($trip->isSplit()) {
                    $trip->final_price = $trip->acceptedOffers()->sum('offered_price');
                } else {
                    $trip->final_price = (float) $offer->offered_price;
                }
            }

            $trip->save();

            try {
                $this->transactionService->createPaymentTransaction($trip, $trip->coupon);
            } catch (\Exception $e) {
                \Illuminate\Support\Facades\Log::error('Failed to create payment transaction: '.$e->getMessage());
            }
        }

        // Clear cache
        $this->clearTripCache($trip->id, $trip->user_id, $trip->accepted_driver_id);

        // Dispatch TripAccepted and TripOfferAccepted events
        $user = $user ?? $trip->user;
        Event::dispatch(new TripAccepted($trip, $offer, $user));
        Event::dispatch(new TripOfferAccepted($trip, $offer, $user));

        // Dispatch TripOfferRejected events for other offers that were automatically rejected (single trips only)
        foreach ($rejectedOffers as $rejectedOffer) {
            Event::dispatch(new TripOfferRejected($trip, $rejectedOffer, $user, 'another_offer_accepted'));
        }

        return $trip;
    }

    /**
     * Accept a fixed-price trip directly (no offer negotiation).
     * Driver accepts at base_price (single) or base_price/required_slots (split).
     *
     * @throws TripStateException
     * @throws OfferNotFoundException
     */
    public function acceptDirect(Trip $trip, Driver $driver, int $vehicleId, ?FareType $fareType = null): Trip
    {
        if ($trip->allows_offers && $trip->organization_id === null) {
            throw new TripStateException('This trip allows offers. Use POST /trips/{trip}/offers to make an offer.');
        }

        if (! $trip->isPending()) {
            throw new TripStateException(trans('messages.unable_to_accept_offer'));
        }

        if (! $trip->driverMatchesExclusiveWindow($driver)) {
            throw new TripStateException(trans('messages.trip_exclusive_window_denied'));
        }

        $fareType ??= FareType::OneWay;

        if (! $trip->fareTypeAllowedForOffer($fareType)) {
            throw new TripStateException(trans('messages.trip_offer_fare_type_invalid'));
        }

        $vehicle = \App\Models\Vehicle::where('id', $vehicleId)
            ->where('driver_id', $driver->id)
            ->verified()
            ->active()
            ->firstOrFail();

        if ($vehicle->vehicle_type_id != $trip->vehicle_type_id) {
            throw new TripStateException('Vehicle type does not match the trip requirement.');
        }

        $pricePerSlot = $trip->listPriceForDriverOffer($fareType);

        $offer = TripOffer::create([
            'trip_id' => $trip->id,
            'driver_id' => $driver->id,
            'vehicle_id' => $vehicleId,
            'offered_price' => $pricePerSlot,
            'fare_type' => $fareType,
            'status' => \App\Enums\TripOffer\Status::Pending,
        ]);

        return $this->acceptOffer($trip, $offer, $driver->user);
    }

    /**
     * Start a trip.
     *
     * @param  Trip  $trip  The trip to start
     * @param  User|null  $user  The user starting the trip (optional, defaults to driver)
     * @return Trip The updated trip with relationships loaded
     *
     * @throws TripStateException
     */
    public function start(Trip $trip, ?User $user = null): Trip
    {
        if ($trip->isSplit()) {
            throw new TripStateException('Split trips use segment start. Use POST /trips/{trip}/segments/{segment}/start instead.');
        }

        // Load primaryTransaction before checking if trip can be started
        if (! $trip->relationLoaded('primaryTransaction')) {
            $trip->load('primaryTransaction');
        }

        if (! $trip->start()) {
            throw new TripStateException(trans('messages.trip_cannot_be_started'));
        }

        $trip = $trip->fresh(['user', 'acceptedDriver.user', 'acceptedVehicle', 'offers', 'primaryTransaction', 'photos']);

        // Clear cache
        $this->clearTripCache($trip->id, $trip->user_id, $trip->accepted_driver_id);

        // Dispatch TripStarted event
        $user = $user ?? $trip->acceptedDriver?->user;
        if ($user) {
            Event::dispatch(new TripStarted($trip, $user));
        }

        return $trip;
    }

    /**
     * Move trip from started to loading (single trips only).
     *
     * @throws TripStateException
     */
    public function moveToLoading(Trip $trip, ?User $user = null): Trip
    {
        if ($trip->isSplit()) {
            throw new TripStateException('Split trips use segment move-to-loading.');
        }

        if (! $user?->isDriver() || $trip->accepted_driver_id !== $user->driver?->id) {
            throw new TripStateException('Only the accepted driver can move this trip to loading.');
        }

        if (! $trip->moveToLoading()) {
            throw new TripStateException('Trip cannot move to loading. It must be in started status.');
        }

        $trip = $trip->fresh(['user', 'acceptedDriver.user', 'acceptedVehicle', 'offers', 'primaryTransaction', 'photos']);
        $this->clearTripCache($trip->id, $trip->user_id, $trip->accepted_driver_id);

        return $trip;
    }

    /**
     * Move trip from loading to aging (single trips only, requires policy_before).
     *
     * @throws TripStateException
     */
    public function moveToAging(Trip $trip, ?User $user = null): Trip
    {
        if ($trip->isSplit()) {
            throw new TripStateException('Split trips use segment move-to-aging.');
        }

        if (! $user?->isDriver() || $trip->accepted_driver_id !== $user->driver?->id) {
            throw new TripStateException('Only the accepted driver can move this trip to aging.');
        }

        if (! $trip->relationLoaded('photos')) {
            $trip->load('photos');
        }

        if (! $trip->moveToAging()) {
            throw new TripStateException('Trip cannot move to aging. It must be in loading status and have policy_before photo uploaded.');
        }

        $trip = $trip->fresh(['user', 'acceptedDriver.user', 'acceptedVehicle', 'offers', 'primaryTransaction', 'photos']);
        $this->clearTripCache($trip->id, $trip->user_id, $trip->accepted_driver_id);

        return $trip;
    }

    /**
     * Complete a trip.
     *
     * @param  Trip  $trip  The trip to complete
     * @param  User|null  $driver  The driver completing the trip (optional, defaults to accepted driver)
     * @return Trip The updated trip with relationships loaded
     *
     * @throws TripStateException
     */
    public function complete(Trip $trip, ?User $driver = null): Trip
    {
        if ($trip->isSplit()) {
            throw new TripStateException('Split trips use segment complete. Use POST /trips/{trip}/segments/{segment}/complete instead.');
        }

        // Load photos relationship to check for mandatory photos
        if (! $trip->relationLoaded('photos')) {
            $trip->load('photos');
        }

        // Trip must be in aging status and have policy_after
        if (! $trip->hasPolicyAfter()) {
            throw new TripStateException(trans('messages.trip_must_have_mandatory_policy_photos'));
        }

        if (! $trip->complete()) {
            throw new TripStateException(trans('messages.trip_cannot_be_completed'));
        }

        $trip = $trip->fresh(['user', 'acceptedDriver.user', 'acceptedVehicle', 'offers', 'primaryTransaction', 'photos']);

        // Handle cash payment completion if not already completed
        if ($trip->primaryTransaction
            && $trip->primaryTransaction->payment_method === \App\Enums\Payment\Method::Cash
            && $trip->primaryTransaction->status !== \App\Enums\Transaction\Status::Completed) {
            try {
                $this->transactionService->completeCashPayment($trip->primaryTransaction);
                $trip->refresh();
            } catch (\Exception $e) {
                \Illuminate\Support\Facades\Log::error('Failed to auto-complete cash payment on trip completion', [
                    'trip_id' => $trip->id,
                    'transaction_id' => $trip->primaryTransaction->id,
                    'error' => $e->getMessage(),
                ]);
                // Don't throw - trip completion should succeed even if cash payment fails
                // The payment can be completed manually later
            }
        }

        // Note: Payment completion for non-cash methods is handled by payment gateway webhook
        // The transaction is completed when payment gateway confirms payment
        // Driver wallet is credited in TransactionService::completeTransaction()

        // Clear cache
        $this->clearTripCache($trip->id, $trip->user_id, $trip->accepted_driver_id);

        // Dispatch TripCompleted event
        $driver = $driver ?? $trip->acceptedDriver?->user;
        if ($driver) {
            Event::dispatch(new TripCompleted($trip, $driver));
        }

        return $trip;
    }

    /**
     * Get segments for a split trip.
     *
     * @return \Illuminate\Database\Eloquent\Collection<int, TripSegment>
     */
    public function getSegments(Trip $trip): \Illuminate\Database\Eloquent\Collection
    {
        return $trip->segments()
            ->with(['driver.user', 'vehicle.vehicleType', 'tripOffer'])
            ->orderBy('slot_index')
            ->get();
    }

    /**
     * Start a trip segment (split trips only).
     *
     * @throws TripStateException
     */
    public function startSegment(TripSegment $segment, ?User $user = null): TripSegment
    {
        $segment->load('trip');
        $trip = $segment->trip;
        if (! $trip->isSplit()) {
            throw new TripStateException('Segment start is only for split trips.');
        }

        $userDriverId = $user?->driver?->id ?? null;
        if ($userDriverId === null && $user?->isDriver()) {
            $user->load('driver');
            $userDriverId = $user->driver?->id;
        }
        if ((int) $segment->driver_id !== (int) ($userDriverId ?? 0)) {
            throw new TripStateException('Only the assigned driver can start this segment.');
        }

        if (! $segment->start()) {
            throw new TripStateException('Segment cannot be started. It may already be started or completed.');
        }

        // For split trips, do NOT set trip status to "started" when one segment starts.
        // Each segment has its own status; only that segment becomes "started". Trip stays
        // "accepted" until all segments are completed (then trip becomes "completed").
        // This avoids any UI showing "all drivers started" when only one driver started.

        $segment->load(['driver.user', 'vehicle.vehicleType', 'tripOffer', 'trip']);
        $this->clearTripCache($trip->id, $trip->user_id, null);

        return $segment;
    }

    /**
     * Complete a trip segment (split trips only).
     *
     * @throws TripStateException
     */
    public function completeSegment(TripSegment $segment, ?User $user = null): TripSegment
    {
        $segment->load('trip');
        $trip = $segment->trip;

        if (! $trip->isSplit()) {
            throw new TripStateException('Segment complete is only for split trips.');
        }

        if ($segment->driver_id !== ($user?->driver?->id ?? null)) {
            throw new TripStateException('Only the assigned driver can complete this segment.');
        }

        if (! $segment->complete()) {
            throw new TripStateException('Segment cannot be completed. It must be in aging status and have policy_after photo uploaded.');
        }

        // When all segments completed, mark trip as completed
        $allCompleted = $trip->segments()
            ->where('status', '!=', \App\Enums\TripSegment\Status::Completed)
            ->doesntExist();

        if ($allCompleted) {
            $trip->update([
                'status' => \App\Enums\Trip\Status::Completed,
                'completed_at' => now(),
            ]);

            // Handle cash payment completion for split trips
            $trip->load('primaryTransaction');
            if ($trip->primaryTransaction
                && $trip->primaryTransaction->payment_method === \App\Enums\Payment\Method::Cash
                && $trip->primaryTransaction->status !== \App\Enums\Transaction\Status::Completed) {
                try {
                    $this->transactionService->completeCashPayment($trip->primaryTransaction);
                } catch (\Exception $e) {
                    \Illuminate\Support\Facades\Log::error('Failed to complete cash payment on split trip completion', [
                        'trip_id' => $trip->id,
                        'error' => $e->getMessage(),
                    ]);
                }
            }

            Event::dispatch(new TripCompleted($trip, $user ?? $segment->driver->user));
        }

        $segment->load(['driver.user', 'vehicle.vehicleType', 'tripOffer', 'trip']);
        $this->clearTripCache($trip->id, $trip->user_id, null);

        return $segment;
    }

    /**
     * Move segment from started to loading (split trips only).
     *
     * @throws TripStateException
     */
    public function moveSegmentToLoading(TripSegment $segment, ?User $user = null): TripSegment
    {
        $segment->load('trip');
        $trip = $segment->trip;

        if (! $trip->isSplit()) {
            throw new TripStateException('Segment move-to-loading is only for split trips.');
        }

        if ($segment->driver_id !== ($user?->driver?->id ?? null)) {
            throw new TripStateException('Only the assigned driver can move this segment to loading.');
        }

        if (! $segment->moveToLoading()) {
            throw new TripStateException('Segment cannot move to loading. It must be in started status.');
        }

        $segment->load(['driver.user', 'vehicle.vehicleType', 'tripOffer', 'trip']);
        $this->clearTripCache($trip->id, $trip->user_id, null);

        return $segment;
    }

    /**
     * Move segment from loading to aging (split trips only, requires policy_before).
     *
     * @throws TripStateException
     */
    public function moveSegmentToAging(TripSegment $segment, ?User $user = null): TripSegment
    {
        $segment->load(['trip', 'photos']);
        $trip = $segment->trip;

        if (! $trip->isSplit()) {
            throw new TripStateException('Segment move-to-aging is only for split trips.');
        }

        if ($segment->driver_id !== ($user?->driver?->id ?? null)) {
            throw new TripStateException('Only the assigned driver can move this segment to aging.');
        }

        if (! $segment->moveToAging()) {
            throw new TripStateException('Segment cannot move to aging. It must be in loading status and have policy_before photo uploaded.');
        }

        $segment->load(['driver.user', 'vehicle.vehicleType', 'tripOffer', 'trip']);
        $this->clearTripCache($trip->id, $trip->user_id, null);

        return $segment;
    }

    /**
     * Cancel a trip.
     *
     * @param  Trip  $trip  The trip to cancel
     * @param  User|null  $cancelledBy  The user cancelling the trip (optional)
     * @param  string|null  $reason  The reason for cancellation (optional)
     * @return Trip The updated trip with relationships loaded
     *
     * @throws TripStateException
     */
    public function cancel(Trip $trip, ?User $cancelledBy = null, ?string $reason = null): Trip
    {
        if (! $trip->cancel($cancelledBy, $reason)) {
            throw new TripStateException(trans('messages.trip_cannot_be_cancelled'));
        }

        $trip = $trip->fresh(['user', 'acceptedDriver.user', 'acceptedVehicle', 'offers', 'photos']);

        // Clear cache
        $this->clearTripCache($trip->id, $trip->user_id, $trip->accepted_driver_id);

        // Dispatch TripCancelled event
        $user = $cancelledBy ?? $trip->user;
        Event::dispatch(new TripCancelled($trip, $user, $reason));

        return $trip;
    }

    /**
     * Apply filters to the query.
     *
     * @param  \Illuminate\Database\Eloquent\Builder  $query
     */
    private function applyFilters($query): void
    {
        // Filter by status (exact match)
        $this->applyExactFilter($query, 'status');

        // Filter by vehicle_type_id (exact match)
        $this->applyExactFilter($query, 'vehicle_type_id');

        // Filter by user_id (exact match)
        $this->applyExactFilter($query, 'user_id');

        // Filter by accepted_driver_id (exact match) - for driver_id filter
        if (request()->filled('driver_id')) {
            $driverId = request()->get('driver_id');
            $query->where('accepted_driver_id', $driverId);
        }

        // Filter by pickup_address (LIKE search)
        $this->applyLikeFilter($query, 'pickup_address');

        // Filter by destination_address (LIKE search)
        $this->applyLikeFilter($query, 'destination_address');
    }
}
