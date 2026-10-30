<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TripPhoto extends Model
{
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'trip_id',
        'segment_id',
        'photo_type',
        'photo_path',
        'description',
        'uploaded_at',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'uploaded_at' => 'datetime',
        ];
    }

    /**
     * Get the trip that owns this photo.
     */
    public function trip(): BelongsTo
    {
        return $this->belongsTo(Trip::class);
    }

    /**
     * Get the segment this photo belongs to (split trips only).
     */
    public function segment(): BelongsTo
    {
        return $this->belongsTo(TripSegment::class, 'segment_id');
    }

    /**
     * Photo type constants
     */
    public const TYPE_POLICY_BEFORE = 'policy_before'; // Before loading (mandatory)
    public const TYPE_POLICY_AFTER = 'policy_after'; // After signature (mandatory)
    public const TYPE_ADDITIONAL_1 = 'additional_1';
    public const TYPE_ADDITIONAL_2 = 'additional_2';
    public const TYPE_ADDITIONAL_3 = 'additional_3';
    public const TYPE_ADDITIONAL_4 = 'additional_4';
    public const TYPE_ADDITIONAL_5 = 'additional_5';
    public const TYPE_ADDITIONAL_6 = 'additional_6';

    /**
     * Get all valid photo types
     */
    public static function getValidTypes(): array
    {
        return [
            self::TYPE_POLICY_BEFORE,
            self::TYPE_POLICY_AFTER,
            self::TYPE_ADDITIONAL_1,
            self::TYPE_ADDITIONAL_2,
            self::TYPE_ADDITIONAL_3,
            self::TYPE_ADDITIONAL_4,
            self::TYPE_ADDITIONAL_5,
            self::TYPE_ADDITIONAL_6,
        ];
    }

    /**
     * Get mandatory photo types
     */
    public static function getMandatoryTypes(): array
    {
        return [
            self::TYPE_POLICY_BEFORE,
            self::TYPE_POLICY_AFTER,
        ];
    }

    /**
     * Check if photo type is mandatory
     */
    public static function isMandatory(string $photoType): bool
    {
        return in_array($photoType, self::getMandatoryTypes(), true);
    }
}
