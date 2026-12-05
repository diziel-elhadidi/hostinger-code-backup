<?php

namespace App\Models;

use App\Enums\Vehicle\PartType;
use App\Enums\Vehicle\Status;
use App\Enums\Vehicle\VerificationStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Vehicle extends Model
{
    /** @use HasFactory<\Database\Factories\VehicleFactory> */
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        // Relationships
        'driver_id',
        'head_id',
        'verified_by',
        'created_by',
        'updated_by',

        // Basic vehicle information
        'make',
        'model',
        'year',
        'color',
        'license_plate',
        'vin',
        'chassis_number',
        'engine_number',

        // Vehicle specifications
        'vehicle_type_id',
        'part_type',
        'fuel_type',
        'transmission',
        'doors',
        'seats',
        'is_primary',
        'number_of_axles',
        'max_load',
        'length',

        // Status and verification
        'status',
        'verification_status',
        'verification_date',
        'verification_notes',

        // Registration information
        'registration_number',
        'registration_expiry',
        'registration_state',

        // Insurance information
        'insurance_provider',
        'insurance_policy_number',
        'insurance_expiry',

        // Inspection information
        'inspection_date',
        'inspection_expiry',
        'inspection_certificate',

        // Vehicle condition and maintenance
        'mileage',
        'condition_rating',
        'last_maintenance_date',
        'next_maintenance_due',

        // Additional information
        'photos',
        'features',
        'notes',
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
            'verification_status' => VerificationStatus::class,
            'part_type' => PartType::class,
            'verification_date' => 'datetime',
            'is_primary' => 'boolean',
            'year' => 'integer',
            'doors' => 'integer',
            'seats' => 'integer',
            'mileage' => 'integer',
            'number_of_axles' => 'integer',
            'condition_rating' => 'decimal:2',
            'max_load' => 'decimal:2',
            'length' => 'decimal:2',
            'registration_expiry' => 'date',
            'insurance_expiry' => 'date',
            'inspection_date' => 'date',
            'inspection_expiry' => 'date',
            'last_maintenance_date' => 'date',
            'next_maintenance_due' => 'date',
            'photos' => 'array',
            'features' => 'array',
        ];
    }

    /**
     * Get the driver that owns this vehicle.
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    /**
     * Get the user who verified this vehicle.
     */
    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    /**
     * Get the user who created this vehicle.
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * Get the user who last updated this vehicle.
     */
    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }

    /**
     * Get the vehicle type.
     */
    public function vehicleType(): BelongsTo
    {
        return $this->belongsTo(VehicleType::class);
    }

    /**
     * Get the head vehicle (for trailers).
     */
    public function head(): BelongsTo
    {
        return $this->belongsTo(Vehicle::class, 'head_id');
    }

    /**
     * Get the trailers attached to this head vehicle.
     */
    public function trailers(): HasMany
    {
        return $this->hasMany(Vehicle::class, 'head_id');
    }

    /**
     * Get all maintenance records for this vehicle.
     */
    public function maintenanceRecords(): HasMany
    {
        return $this->hasMany(VehicleMaintenance::class);
    }

    /**
     * Get all maintenance schedules for this vehicle.
     */
    public function maintenanceSchedules(): HasMany
    {
        return $this->hasMany(VehicleMaintenanceSchedule::class);
    }

    /**
     * Check if the vehicle is active.
     */
    public function isActive(): bool
    {
        return $this->status === Status::Active;
    }

    /**
     * Check if the vehicle is verified.
     */
    public function isVerified(): bool
    {
        return $this->verification_status === VerificationStatus::Verified;
    }

    /**
     * Check if the vehicle is primary.
     */
    public function isPrimary(): bool
    {
        return $this->is_primary === true;
    }

    /**
     * Scope a query to only include active vehicles.
     */
    public function scopeActive($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Active->value);
    }

    /**
     * Scope a query to only include verified vehicles.
     */
    public function scopeVerified($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('verification_status', VerificationStatus::Verified->value);
    }

    /**
     * Scope a query to only include primary vehicles.
     */
    public function scopePrimary($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('is_primary', true);
    }

    /**
     * Scope a query to filter by status.
     */
    public function scopeStatus($query, Status $status): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', $status->value);
    }

    /**
     * Scope a query to only include regular vehicles.
     */
    public function scopeRegular($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('part_type', PartType::Regular->value);
    }

    /**
     * Scope a query to only include head vehicles.
     */
    public function scopeHeads($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('part_type', PartType::Head->value);
    }

    /**
     * Scope a query to only include trailer vehicles.
     */
    public function scopeTrailers($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('part_type', PartType::Trailer->value);
    }

    /**
     * Check if the vehicle is a head.
     */
    public function isHead(): bool
    {
        return $this->part_type === PartType::Head;
    }

    /**
     * Check if the vehicle is a trailer.
     */
    public function isTrailer(): bool
    {
        return $this->part_type === PartType::Trailer;
    }

    /**
     * Check if the vehicle is regular.
     */
    public function isRegular(): bool
    {
        return $this->part_type === PartType::Regular;
    }
}
