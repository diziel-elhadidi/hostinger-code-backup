<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Builder;

class TripRating extends Model
{
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'trip_id',
        'rated_by_user_id',
        'rated_driver_id',
        'rated_user_id',
        'overall_rating',
        'punctuality_rating',
        'service_rating',
        'cleanliness_rating',
        'communication_rating',
        'safety_rating',
        'courtesy_rating',
        'review_text',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'overall_rating' => 'decimal:2',
            'punctuality_rating' => 'decimal:2',
            'service_rating' => 'decimal:2',
            'cleanliness_rating' => 'decimal:2',
            'communication_rating' => 'decimal:2',
            'safety_rating' => 'decimal:2',
            'courtesy_rating' => 'decimal:2',
        ];
    }

    /**
     * Boot the model.
     */
    protected static function booted(): void
    {
        static::creating(function (TripRating $rating) {
            // Ensure either rated_driver_id or rated_user_id is set, but not both
            if (($rating->rated_driver_id && $rating->rated_user_id) || 
                (!$rating->rated_driver_id && !$rating->rated_user_id)) {
                throw new \InvalidArgumentException('Either rated_driver_id or rated_user_id must be set, but not both.');
            }
        });
    }

    /**
     * Get the trip that this rating belongs to.
     */
    public function trip(): BelongsTo
    {
        return $this->belongsTo(Trip::class);
    }

    /**
     * Get the user who gave this rating.
     */
    public function ratedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'rated_by_user_id');
    }

    /**
     * Get the driver being rated (if applicable).
     */
    public function ratedDriver(): BelongsTo
    {
        return $this->belongsTo(Driver::class, 'rated_driver_id');
    }

    /**
     * Get the user being rated (if applicable).
     */
    public function ratedUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'rated_user_id');
    }

    /**
     * Scope a query to only include ratings for a specific trip.
     */
    public function scopeForTrip(Builder $query, Trip $trip): Builder
    {
        return $query->where('trip_id', $trip->id);
    }

    /**
     * Scope a query to only include ratings by a specific user.
     */
    public function scopeByUser(Builder $query, User $user): Builder
    {
        return $query->where('rated_by_user_id', $user->id);
    }

    /**
     * Scope a query to only include ratings for a specific driver.
     */
    public function scopeForDriver(Builder $query, Driver $driver): Builder
    {
        return $query->where('rated_driver_id', $driver->id);
    }

    /**
     * Scope a query to only include ratings for a specific user (as the rated entity).
     */
    public function scopeForUser(Builder $query, User $user): Builder
    {
        return $query->where('rated_user_id', $user->id);
    }
}

