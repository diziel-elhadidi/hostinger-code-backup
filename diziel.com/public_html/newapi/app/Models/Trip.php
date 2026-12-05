<?php

namespace App\Models;

use App\Enums\Payment\Status as PaymentStatus;
use App\Enums\Transaction\Type as TransactionType;
use App\Enums\Trip\FareType;
use App\Enums\Trip\RouteMode;
use App\Enums\Trip\Status;
use App\Enums\Trip\Type as TripType;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Facades\DB;

class Trip extends Model
{
    /** @use HasFactory<\Database\Factories\TripFactory> */
    use HasFactory;
    use \App\Traits\BelongsToOrganization;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'user_id',
        'organization_id',
        'allows_offers',
        'exclusive_driver_ids',
        'exclusive_until',
        'exclusive_duration_minutes',
        'trip_title',
        'status',
        'pickup_address',
        'pickup_lat',
        'pickup_lng',
        'pickup_date',
        'destination_address',
        'destination_lat',
        'destination_lng',
        'destination_date',
        'vehicle_type_id',
        'base_price',
        'round_trip_price',
        'pricing_type',
        'price_per_unit',
        'scheduled_at',
        'description',
        'notes',
        'accommodation_paid_by',
        'accommodation_amount',
        'tips_paid_by',
        'tips_amount',
        'road_expenses_paid_by',
        'road_expenses_amount',
        'deposit_paid_by',
        'deposit_amount',
        'weight',
        'material',
        'weight_unit_id',
        'total_weight',
        'slot_capacity',
        'required_slots',
        'trip_type',
        'route_mode',
        'accepted_driver_id',
        'accepted_vehicle_id',
        'accepted_at',
        'started_at',
        'completed_at',
        'cancelled_at',
        'cancelled_by',
        'cancellation_reason',
        'final_price',
        'selected_fare_type',
        'payment_status',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'status' => Status::class,
            'allows_offers' => 'boolean',
            'exclusive_until' => 'datetime',
            'exclusive_driver_ids' => 'array',
            'scheduled_at' => 'datetime',
            'pickup_date' => 'datetime',
            'destination_date' => 'datetime',
            'accepted_at' => 'datetime',
            'started_at' => 'datetime',
            'completed_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'base_price' => 'decimal:2',
            'round_trip_price' => 'decimal:2',
            'price_per_unit' => 'decimal:2',
            'pickup_lat' => 'decimal:8',
            'pickup_lng' => 'decimal:8',
            'destination_lat' => 'decimal:8',
            'destination_lng' => 'decimal:8',
            'final_price' => 'decimal:2',
            'payment_status' => PaymentStatus::class,
            'total_weight' => 'decimal:2',
            'slot_capacity' => 'decimal:2',
            'trip_type' => TripType::class,
            'route_mode' => RouteMode::class,
            'selected_fare_type' => FareType::class,
            'accommodation_amount' => 'decimal:2',
            'tips_amount' => 'decimal:2',
            'road_expenses_amount' => 'decimal:2',
            'deposit_amount' => 'decimal:2',
        ];
    }

    /**
     * Get the user that owns the trip.
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Get the organization this trip belongs to.
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    /**
     * Check if the exclusive window is active (trip is pending and exclusive_until is in the future).
     */
    public function isExclusiveWindowActive(): bool
    {
        if (! $this->isPending()) {
            return false;
        }

        $driverIds = $this->exclusive_driver_ids;
        if (empty($driverIds) || ! is_array($driverIds)) {
            return false;
        }

        $exclusiveUntil = $this->exclusive_until;
        if (! $exclusiveUntil) {
            return false;
        }

        return now()->lt($exclusiveUntil);
    }

    /**
     * While exclusive_until is in the future, only drivers listed in exclusive_driver_ids may see/accept
     * (when the list is non-empty). Empty list during an active window means no restriction.
     */
    public function driverMatchesExclusiveWindow(Driver $driver): bool
    {
        $until = $this->exclusive_until;
        if (! $until || ! now()->lt($until)) {
            return true;
        }

        $ids = $this->exclusive_driver_ids;
        if (! is_array($ids) || $ids === []) {
            return true;
        }

        $normalized = array_map(static fn ($id) => (int) $id, $ids);

        return in_array((int) $driver->id, $normalized, true);
    }

    /**
     * Get the drivers that have exclusive access during the window.
     *
     * @return \Illuminate\Database\Eloquent\Collection<int, Driver>
     */
    public function exclusiveDrivers(): \Illuminate\Database\Eloquent\Collection
    {
        $ids = $this->exclusive_driver_ids ?? [];

        if (empty($ids)) {
            return new \Illuminate\Database\Eloquent\Collection;
        }

        return Driver::whereIn('id', $ids)->get();
    }

    /**
     * Get the weight unit for this trip.
     */
    public function weightUnit(): BelongsTo
    {
        return $this->belongsTo(WeightUnit::class);
    }

    /**
     * Get the vehicle type for this trip.
     */
    public function vehicleType(): BelongsTo
    {
        return $this->belongsTo(VehicleType::class, 'vehicle_type_id');
    }

    /**
     * Get the driver who accepted the trip.
     */
    public function acceptedDriver(): BelongsTo
    {
        return $this->belongsTo(Driver::class, 'accepted_driver_id');
    }

    /**
     * Get the vehicle that was accepted for the trip.
     */
    public function acceptedVehicle(): BelongsTo
    {
        return $this->belongsTo(Vehicle::class, 'accepted_vehicle_id');
    }

    /**
     * Get the user who cancelled the trip.
     */
    public function cancelledByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'cancelled_by');
    }

    /**
     * Get all ratings for this trip.
     */
    public function ratings(): HasMany
    {
        return $this->hasMany(TripRating::class);
    }

    /**
     * Get all messages for this trip.
     */
    public function messages(): HasMany
    {
        return $this->hasMany(TripMessage::class);
    }

    /**
     * Get all offers for this trip.
     */
    public function offers(): HasMany
    {
        return $this->hasMany(TripOffer::class);
    }

    /**
     * Get all photos for this trip.
     */
    public function photos(): HasMany
    {
        return $this->hasMany(TripPhoto::class);
    }

    /**
     * Get policy photos (before and after) for single trips (segment_id null).
     */
    public function policyPhotos(): HasMany
    {
        return $this->hasMany(TripPhoto::class)
            ->whereNull('segment_id')
            ->whereIn('photo_type', [TripPhoto::TYPE_POLICY_BEFORE, TripPhoto::TYPE_POLICY_AFTER]);
    }

    /**
     * Get photos for a specific segment (split trips).
     */
    public function segmentPhotos(int $segmentId): HasMany
    {
        return $this->hasMany(TripPhoto::class)
            ->where('segment_id', $segmentId);
    }

    /**
     * Get additional photos (optional).
     */
    public function additionalPhotos(): HasMany
    {
        return $this->hasMany(TripPhoto::class)
            ->whereIn('photo_type', [
                TripPhoto::TYPE_ADDITIONAL_1,
                TripPhoto::TYPE_ADDITIONAL_2,
                TripPhoto::TYPE_ADDITIONAL_3,
                TripPhoto::TYPE_ADDITIONAL_4,
                TripPhoto::TYPE_ADDITIONAL_5,
                TripPhoto::TYPE_ADDITIONAL_6,
            ]);
    }

    /**
     * Check if trip has all mandatory policy photos.
     * Single trips: trip-level photos (segment_id null). Split trips: each segment must have both.
     */
    public function hasMandatoryPolicyPhotos(): bool
    {
        if ($this->isSplit()) {
            foreach ($this->segments as $segment) {
                if (! $segment->hasMandatoryPolicyPhotos()) {
                    return false;
                }
            }
            return $this->segments->isNotEmpty();
        }

        $mandatoryTypes = TripPhoto::getMandatoryTypes();
        $existingTypes = $this->photos()
            ->whereNull('segment_id')
            ->whereIn('photo_type', $mandatoryTypes)
            ->pluck('photo_type')
            ->toArray();

        return count($mandatoryTypes) === count($existingTypes) &&
               empty(array_diff($mandatoryTypes, $existingTypes));
    }

    /**
     * Check if trip has policy_before (single trips only).
     */
    public function hasPolicyBefore(): bool
    {
        return $this->photos()
            ->whereNull('segment_id')
            ->where('photo_type', TripPhoto::TYPE_POLICY_BEFORE)
            ->exists();
    }

    /**
     * Check if trip has policy_after (single trips only).
     */
    public function hasPolicyAfter(): bool
    {
        return $this->photos()
            ->whereNull('segment_id')
            ->where('photo_type', TripPhoto::TYPE_POLICY_AFTER)
            ->exists();
    }

    /**
     * Get only pending offers for this trip.
     */
    public function pendingOffers(): HasMany
    {
        return $this->hasMany(TripOffer::class)
            ->where('status', \App\Enums\TripOffer\Status::Pending->value);
    }

    /**
     * Get only accepted offers for this trip.
     */
    public function acceptedOffers(): HasMany
    {
        return $this->hasMany(TripOffer::class)
            ->where('status', \App\Enums\TripOffer\Status::Accepted->value);
    }

    /**
     * Get all segments for this trip (split shipments only).
     */
    public function segments(): HasMany
    {
        return $this->hasMany(TripSegment::class)->orderBy('slot_index');
    }

    /**
     * Check if this is a split shipment (multiple drivers).
     */
    public function isSplit(): bool
    {
        return $this->trip_type === TripType::Split
            && ($this->required_slots ?? 1) > 1;
    }

    /**
     * Trip is advertised as go + return with a bundled price tier.
     */
    public function isRoundTripListing(): bool
    {
        return $this->route_mode === RouteMode::RoundTrip;
    }

    /**
     * Owner-published total trip price for one direction (one_way tier).
     */
    public function oneWayListPriceWhole(): float
    {
        return (float) $this->base_price;
    }

    /**
     * Owner-published total for both directions when round-trip tier is enabled.
     */
    public function roundTripListPriceWhole(): ?float
    {
        if (! $this->isRoundTripListing() || $this->round_trip_price === null) {
            return null;
        }

        return (float) $this->round_trip_price;
    }

    /**
     * Full-trip list price for a fare tier (before split-per-slot division).
     */
    public function publishedWholePriceForFare(FareType $fare): float
    {
        if ($fare === FareType::RoundTrip && ($p = $this->roundTripListPriceWhole()) !== null) {
            return $p;
        }

        return $this->oneWayListPriceWhole();
    }

    /**
     * Price drivers compare against in offers: full trip for single, per-slot for split.
     */
    public function listPriceForDriverOffer(FareType $fare): float
    {
        $whole = $this->publishedWholePriceForFare($fare);
        if ($this->isSplit()) {
            $slots = max(1, (int) ($this->required_slots ?? 1));

            return round($whole / $slots, 2);
        }

        return round($whole, 2);
    }

    public function fareTypeAllowedForOffer(FareType $fare): bool
    {
        if ($fare === FareType::RoundTrip) {
            return $this->isRoundTripListing() && $this->round_trip_price !== null;
        }

        return true;
    }

    /**
     * Gross list amount for fee / coupon context after a fare tier is chosen.
     */
    public function billingListWholeAmount(?FareType $fare = null): float
    {
        $fare ??= $this->selected_fare_type ?? FareType::OneWay;

        return $this->publishedWholePriceForFare($fare);
    }

    /**
     * Get driver IDs that can be rated for this trip.
     * Single trips: accepted_driver_id. Split trips: drivers from segments.
     *
     * @return array<int>
     */
    public function getDriverIdsForRating(): array
    {
        if ($this->isSplit()) {
            return $this->segments()->pluck('driver_id')->filter()->values()->all();
        }

        return $this->accepted_driver_id ? [$this->accepted_driver_id] : [];
    }


    /**
     * Get the number of accepted/filled slots for split trips.
     */
    public function acceptedSlotsCount(): int
    {
        return $this->segments()->count();
    }

    /**
     * Get the coupon used for this trip.
     * Returns coupon from the primary transaction (if exists).
     * Note: This is accessed through the primaryTransaction relationship.
     * For eager loading, use: Trip::with('primaryTransaction.coupon')
     */
    public function getCouponAttribute(): ?Coupon
    {
        return $this->primaryTransaction?->coupon;
    }

    /**
     * Get the discount amount for this trip.
     * Returns discount amount from the primary transaction (if exists).
     */
    public function getDiscountAmountAttribute(): float
    {
        return $this->primaryTransaction?->discount_amount ?? 0;
    }

    /**
     * Get the coupon ID for this trip.
     * Returns coupon ID from the primary transaction (if exists).
     */
    public function getCouponIdAttribute(): ?int
    {
        return $this->primaryTransaction?->coupon_id;
    }

    /**
     * Get all transactions for this trip.
     */
    public function transactions(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }

    /**
     * Get the primary payment transaction for this trip.
     * This is the main payment transaction (type = 'payment').
     */
    public function primaryTransaction(): HasOne
    {
        return $this->hasOne(Transaction::class)
            ->where('type', TransactionType::Payment->value)
            ->latest(); // Get the most recent payment transaction if multiple exist
    }

    /**
     * Get the transaction for this trip (backward compatibility).
     * Returns the primary payment transaction.
     */
    public function transaction(): ?Transaction
    {
        return $this->primaryTransaction;
    }

    /**
     * Check if the trip is pending.
     */
    public function isPending(): bool
    {
        return $this->status === Status::Pending;
    }

    /**
     * Check if the trip is accepted.
     */
    public function isAccepted(): bool
    {
        return $this->status === Status::Accepted;
    }

    /**
     * Check if the trip is started.
     */
    public function isStarted(): bool
    {
        return $this->status === Status::Started;
    }

    /**
     * Check if the trip is loading.
     */
    public function isLoading(): bool
    {
        return $this->status === Status::Loading;
    }

    /**
     * Check if the trip is aging (in transit/delivery).
     */
    public function isAging(): bool
    {
        return $this->status === Status::Aging;
    }

    /**
     * Check if the trip is completed.
     */
    public function isCompleted(): bool
    {
        return $this->status === Status::Completed;
    }

    /**
     * Check if the trip is cancelled.
     */
    public function isCancelled(): bool
    {
        return $this->status === Status::Cancelled;
    }

    /**
     * Check if the trip can be started.
     * Trip can only be started if:
     * 1. Status is Accepted
     * 2. Payment status is Paid (for online payments) OR payment method is Cash with pending status
     * 3. If payment method is not set (null), treat as cash (default) and allow starting with pending status
     */
    public function canBeStarted(): bool
    {
        if ($this->status !== Status::Accepted) {
            return false;
        }

        // For online payments, payment must be completed
        if ($this->payment_status === PaymentStatus::Paid) {
            return true;
        }

        // For cash payments, allow starting trip with pending payment status
        // Payment will be completed when trip is completed
        $transaction = $this->primaryTransaction;
        if ($transaction && $transaction->payment_method === \App\Enums\Payment\Method::Cash) {
            return $this->payment_status === PaymentStatus::Pending;
        }

        // If payment method is not set (null), treat as cash (default)
        // This allows starting trip even if payment method hasn't been explicitly selected
        if ($transaction && $transaction->payment_method === null) {
            return $this->payment_status === PaymentStatus::Pending;
        }

        return false;
    }

    /**
     * Check if the trip can be cancelled.
     */
    public function canBeCancelled(): bool
    {
        return in_array($this->status, [Status::Pending, Status::Accepted, Status::Started, Status::Loading, Status::Aging], true);
    }

    /**
     * Move trip from started to loading.
     */
    public function moveToLoading(): bool
    {
        if ($this->status !== Status::Started) {
            return false;
        }

        $this->update(['status' => Status::Loading]);

        return true;
    }

    /**
     * Move trip from loading to aging (requires policy_before).
     */
    public function moveToAging(): bool
    {
        if ($this->status !== Status::Loading) {
            return false;
        }

        if (! $this->hasPolicyBefore()) {
            return false;
        }

        $this->update(['status' => Status::Aging]);

        return true;
    }

    /**
     * Accept an offer for this trip (single trip only).
     */
    public function acceptOffer(TripOffer $offer): bool
    {
        if ($this->status !== Status::Pending) {
            return false;
        }

        if ($offer->trip_id !== $this->id || $offer->status !== \App\Enums\TripOffer\Status::Pending) {
            return false;
        }

        return DB::transaction(function () use ($offer) {
            // Update trip
            $this->update([
                'status' => Status::Accepted,
                'accepted_driver_id' => $offer->driver_id,
                'accepted_vehicle_id' => $offer->vehicle_id,
                'accepted_at' => now(),
            ]);

            // Accept the offer
            $offer->accept();

            // Reject all other pending offers
            $this->offers()
                ->where('id', '!=', $offer->id)
                ->where('status', \App\Enums\TripOffer\Status::Pending)
                ->get()
                ->each(fn ($otherOffer) => $otherOffer->reject());

            return true;
        });
    }

    /**
     * Accept an offer for a split trip (creates TripSegment, does not reject other offers).
     */
    public function acceptOfferForSplit(TripOffer $offer): bool
    {
        if ($this->status !== Status::Pending) {
            return false;
        }

        if (! $this->isSplit()) {
            return false;
        }

        if ($offer->trip_id !== $this->id || $offer->status !== \App\Enums\TripOffer\Status::Pending) {
            return false;
        }

        $acceptedCount = $this->acceptedSlotsCount();
        if ($acceptedCount >= $this->required_slots) {
            return false;
        }

        // Driver cannot have more than one accepted offer for this trip
        $driverAlreadyAccepted = $this->segments()
            ->where('driver_id', $offer->driver_id)
            ->exists();

        if ($driverAlreadyAccepted) {
            return false;
        }

        return DB::transaction(function () use ($offer) {
            $slotIndex = $this->acceptedSlotsCount() + 1;

            TripSegment::create([
                'trip_id' => $this->id,
                'slot_index' => $slotIndex,
                'driver_id' => $offer->driver_id,
                'vehicle_id' => $offer->vehicle_id,
                'trip_offer_id' => $offer->id,
                'status' => \App\Enums\TripSegment\Status::Pending,
            ]);

            $offer->accept();

            $acceptedCount = $this->segments()->count();
            if ($acceptedCount >= $this->required_slots) {
                $this->update([
                    'status' => Status::Accepted,
                    'accepted_at' => now(),
                ]);
            }

            return true;
        });
    }

    /**
     * Start the trip.
     */
    public function start(): bool
    {
        if (! $this->canBeStarted()) {
            return false;
        }

        $this->update([
            'status' => Status::Started,
            'started_at' => now(),
        ]);

        return true;
    }

    /**
     * Complete the trip (requires status=aging and policy_after).
     */
    public function complete(): bool
    {
        if ($this->status !== Status::Aging) {
            return false;
        }

        if (! $this->hasPolicyAfter()) {
            return false;
        }

        $this->update([
            'status' => Status::Completed,
            'completed_at' => now(),
        ]);

        return true;
    }

    /**
     * Cancel the trip.
     */
    public function cancel(?User $cancelledBy = null, ?string $reason = null): bool
    {
        if (! $this->canBeCancelled()) {
            return false;
        }

        $this->update([
            'status' => Status::Cancelled,
            'cancelled_at' => now(),
            'cancelled_by' => $cancelledBy?->id,
            'cancellation_reason' => $reason,
        ]);

        return true;
    }

    /**
     * Scope a query to only include pending trips.
     */
    public function scopePending($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Pending->value);
    }

    /**
     * Scope a query to only include accepted trips.
     */
    public function scopeAccepted($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Accepted->value);
    }

    /**
     * Scope a query to only include started trips.
     */
    public function scopeStarted($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Started->value);
    }

    /**
     * Scope a query to only include completed trips.
     */
    public function scopeCompleted($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Completed->value);
    }

    /**
     * Scope a query to only include cancelled trips.
     */
    public function scopeCancelled($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Cancelled->value);
    }

    /**
     * Scope a query to filter by vehicle type.
     */
    public function scopeForVehicleType($query, int $vehicleTypeId): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('vehicle_type_id', $vehicleTypeId);
    }

    /**
     * Scope a query to filter by multiple vehicle types.
     *
     * @param  array<int>  $vehicleTypeIds
     */
    public function scopeForVehicleTypes($query, array $vehicleTypeIds): \Illuminate\Database\Eloquent\Builder
    {
        return $query->whereIn('vehicle_type_id', $vehicleTypeIds);
    }

    /**
     * Scope a query to filter by status.
     * Accepts either a single Status enum or an array of Status enums/values.
     *
     * @param  Status|array<Status|string>  $status
     */
    public function scopeStatus($query, Status|array $status): \Illuminate\Database\Eloquent\Builder
    {
        if (is_array($status)) {
            $statusValues = array_map(function ($s) {
                if ($s instanceof Status) {
                    return $s->value;
                }
                // Try to convert string to Status enum
                try {
                    return Status::from($s)->value;
                } catch (\ValueError $e) {
                    return $s; // Return as-is if conversion fails
                }
            }, $status);

            return $query->whereIn('status', $statusValues);
        }

        return $query->where('status', $status->value);
    }

    /**
     * Scope a query to only include trips for a specific user.
     */
    public function scopeForUser($query, User $user): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('user_id', $user->id);
    }

    /**
     * Scope a query to only include trips for a specific driver.
     * For single trips: accepted_driver_id. For split trips: has segment assigned to driver.
     */
    public function scopeForDriver($query, Driver $driver): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where(function ($q) use ($driver) {
            $q->where('accepted_driver_id', $driver->id)
                ->orWhereHas('segments', fn ($sq) => $sq->where('driver_id', $driver->id));
        });
    }

    /**
     * Trips shown on the organization dashboard: created as company trips, or any trip
     * where an org driver accepted (single) or holds a split segment.
     */
    public function scopeForOrganizationStaff($query, int $organizationId): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where(function ($q) use ($organizationId) {
            $q->where('organization_id', $organizationId)
                ->orWhereHas('acceptedDriver', fn ($dq) => $dq->where('organization_id', $organizationId))
                ->orWhereHas('segments.driver', fn ($dq) => $dq->where('organization_id', $organizationId));
        });
    }

    /**
     * Whether organization dashboard users may view this trip (list/show authorization).
     */
    public function isVisibleToOrganization(int $organizationId): bool
    {
        if ((int) ($this->organization_id ?? 0) === $organizationId) {
            return true;
        }

        if ($this->accepted_driver_id) {
            $driverOrgId = $this->relationLoaded('acceptedDriver')
                ? $this->acceptedDriver?->organization_id
                : Driver::whereKey($this->accepted_driver_id)->value('organization_id');
            if ((int) ($driverOrgId ?? 0) === $organizationId) {
                return true;
            }
        }

        return $this->segments()
            ->whereHas('driver', fn ($q) => $q->where('organization_id', $organizationId))
            ->exists();
    }
}
