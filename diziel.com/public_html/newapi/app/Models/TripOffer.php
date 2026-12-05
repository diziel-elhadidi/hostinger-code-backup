<?php

namespace App\Models;

use App\Enums\Trip\FareType;
use App\Enums\TripOffer\Status;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

class TripOffer extends Model
{
    /** @use HasFactory<\Database\Factories\TripOfferFactory> */
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'trip_id',
        'driver_id',
        'vehicle_id',
        'offered_price',
        'fare_type',
        'notes',
        'accommodation_paid_by',
        'accommodation_amount',
        'tips_paid_by',
        'tips_amount',
        'road_expenses_paid_by',
        'road_expenses_amount',
        'deposit_paid_by',
        'deposit_amount',
        'status',
        'expires_at',
        'accepted_at',
        'rejected_at',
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
            'fare_type' => FareType::class,
            'offered_price' => 'decimal:2',
            'accommodation_amount' => 'decimal:2',
            'tips_amount' => 'decimal:2',
            'road_expenses_amount' => 'decimal:2',
            'deposit_amount' => 'decimal:2',
            'expires_at' => 'datetime',
            'accepted_at' => 'datetime',
            'rejected_at' => 'datetime',
        ];
    }

    /**
     * Get the trip this offer is for.
     */
    public function trip(): BelongsTo
    {
        return $this->belongsTo(Trip::class);
    }

    /**
     * Get the driver who made this offer.
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    /**
     * Get the vehicle for this offer.
     */
    public function vehicle(): BelongsTo
    {
        return $this->belongsTo(Vehicle::class);
    }

    /**
     * Get the segment created when this offer is accepted (split trips only).
     */
    public function segment(): HasOne
    {
        return $this->hasOne(TripSegment::class, 'trip_offer_id');
    }

    /**
     * Check if the offer is pending.
     */
    public function isPending(): bool
    {
        return $this->status === Status::Pending;
    }

    /**
     * Check if the offer is accepted.
     */
    public function isAccepted(): bool
    {
        return $this->status === Status::Accepted;
    }

    /**
     * Check if the offer is rejected.
     */
    public function isRejected(): bool
    {
        return $this->status === Status::Rejected;
    }

    /**
     * Check if the offer is withdrawn.
     */
    public function isWithdrawn(): bool
    {
        return $this->status === Status::Withdrawn;
    }

    /**
     * Accept the offer.
     */
    public function accept(): bool
    {
        if ($this->status !== Status::Pending) {
            return false;
        }

        $this->update([
            'status' => Status::Accepted,
            'accepted_at' => now(),
        ]);

        return true;
    }

    /**
     * Reject the offer.
     */
    public function reject(): bool
    {
        if ($this->status !== Status::Pending) {
            return false;
        }

        $this->update([
            'status' => Status::Rejected,
            'rejected_at' => now(),
        ]);

        return true;
    }

    /**
     * Withdraw the offer.
     */
    public function withdraw(): bool
    {
        if ($this->status !== Status::Pending) {
            return false;
        }

        $this->update([
            'status' => Status::Withdrawn,
        ]);

        return true;
    }

    /**
     * Scope a query to only include pending offers.
     */
    public function scopePending($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Pending->value);
    }

    /**
     * Scope a query to only include accepted offers.
     */
    public function scopeAccepted($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Accepted->value);
    }

    /**
     * Scope a query to only include rejected offers.
     */
    public function scopeRejected($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Rejected->value);
    }

    /**
     * Scope a query to filter offers for a specific trip.
     */
    public function scopeForTrip($query, int $tripId): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('trip_id', $tripId);
    }

    /**
     * Scope a query to filter offers for a specific driver.
     */
    public function scopeForDriver($query, int $driverId): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('driver_id', $driverId);
    }

    /**
     * Scope a query to filter by status.
     */
    public function scopeStatus($query, Status $status): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', $status->value);
    }

    /**
     * Check if the offer has expired.
     */
    public function isExpired(): bool
    {
        return $this->expires_at && $this->expires_at->isPast();
    }

    /**
     * Scope a query to only include active (non-expired) pending offers.
     */
    public function scopeActive($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->pending()
            ->where(function ($q) {
                $q->whereNull('expires_at')
                    ->orWhere('expires_at', '>', now());
            });
    }

    /**
     * Scope a query to only include expired pending offers.
     */
    public function scopeExpired($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->pending()
            ->whereNotNull('expires_at')
            ->where('expires_at', '<=', now());
    }
}
