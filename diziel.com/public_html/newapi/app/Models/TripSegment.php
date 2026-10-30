<?php

namespace App\Models;

use App\Enums\TripSegment\Status;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TripSegment extends Model
{
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'trip_id',
        'slot_index',
        'driver_id',
        'vehicle_id',
        'trip_offer_id',
        'status',
        'started_at',
        'completed_at',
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
            'started_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    /**
     * Get the trip this segment belongs to.
     */
    public function trip(): BelongsTo
    {
        return $this->belongsTo(Trip::class);
    }

    /**
     * Get the driver assigned to this segment.
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    /**
     * Get the vehicle assigned to this segment.
     */
    public function vehicle(): BelongsTo
    {
        return $this->belongsTo(Vehicle::class);
    }

    /**
     * Get the offer this segment was created from.
     */
    public function tripOffer(): BelongsTo
    {
        return $this->belongsTo(TripOffer::class, 'trip_offer_id');
    }

    /**
     * Get photos for this segment.
     */
    public function photos(): HasMany
    {
        return $this->hasMany(TripPhoto::class, 'segment_id');
    }

    /**
     * Check if segment has all mandatory policy photos.
     */
    public function hasMandatoryPolicyPhotos(): bool
    {
        $hasBefore = $this->photos()->where('photo_type', TripPhoto::TYPE_POLICY_BEFORE)->exists();
        $hasAfter = $this->photos()->where('photo_type', TripPhoto::TYPE_POLICY_AFTER)->exists();

        return $hasBefore && $hasAfter;
    }

    /**
     * Check if segment has policy_before.
     */
    public function hasPolicyBefore(): bool
    {
        return $this->photos()->where('photo_type', TripPhoto::TYPE_POLICY_BEFORE)->exists();
    }

    /**
     * Check if segment has policy_after.
     */
    public function hasPolicyAfter(): bool
    {
        return $this->photos()->where('photo_type', TripPhoto::TYPE_POLICY_AFTER)->exists();
    }

    /**
     * Check if the segment is pending.
     */
    public function isPending(): bool
    {
        return $this->status === Status::Pending;
    }

    /**
     * Check if the segment is started.
     */
    public function isStarted(): bool
    {
        return $this->status === Status::Started;
    }

    /**
     * Check if the segment is loading.
     */
    public function isLoading(): bool
    {
        return $this->status === Status::Loading;
    }

    /**
     * Check if the segment is aging.
     */
    public function isAging(): bool
    {
        return $this->status === Status::Aging;
    }

    /**
     * Check if the segment is completed.
     */
    public function isCompleted(): bool
    {
        return $this->status === Status::Completed;
    }

    /**
     * Start the segment.
     */
    public function start(): bool
    {
        if ($this->status !== Status::Pending) {
            return false;
        }

        $this->update([
            'status' => Status::Started,
            'started_at' => now(),
        ]);

        return true;
    }

    /**
     * Move segment from started to loading.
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
     * Move segment from loading to aging (requires policy_before).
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
     * Complete the segment (requires status=aging and policy_after).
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
}
