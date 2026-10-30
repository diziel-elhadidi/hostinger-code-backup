<?php

namespace App\Models;

use App\Support\NationalIdNormalizer;
use App\Enums\Driver\AvailabilityStatus;
use App\Enums\Driver\BackgroundCheckStatus;
use App\Enums\Driver\DrugTestStatus;
use App\Enums\Driver\Status;
use App\Models\TripRating;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Driver extends Model
{
    /** @use HasFactory<\Database\Factories\DriverFactory> */
    use HasFactory;
    use \App\Traits\BelongsToOrganization;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        // Relationships
        'user_id',
        'organization_id',
        'sees_consumer_trips',
        'verified_by',
        'governorate_id',

        // Address & Location
        'address',

        // Driver Information
        'driver_type',
        'national_id',

        // Emergency Contact
        'emergency_contact_name',
        'emergency_contact_phone',

        // Status & Availability
        'status',
        'availability_status',
        'verified_at',
        'verification_notes',

        // License Information
        'license_number',
        'license_class',
        'license_type',
        'license_degree',
        'license_issue_date',
        'license_expiry_date',
        'license_issuing_state',
        'license_issuing_country',

        // Statistics
        'rating',
        'total_rides',
        'completed_rides',
        'cancelled_rides',
        'total_earnings',

        // Location
        'current_lat',
        'current_lng',
        'current_address',
        'location_updated_at',

        // Timestamps
        'joined_at',
        'last_active_at',

        // Background Check
        'background_check_status',
        'background_check_date',
        'criminal_record_file',

        // Drug Test
        'drug_test_status',
        'drug_test_date',
        'drug_test_file',

        // Insurance
        'insurance_provider',
        'insurance_policy_number',
        'insurance_expiry_date',

        // Bank Account
        'bank_name',
        'bank_account_holder',
        'bank_account_number_encrypted',
        'bank_routing_number',
    ];

    public function setNationalIdAttribute(mixed $value): void
    {
        $normalized = NationalIdNormalizer::normalize($value);
        $this->attributes['national_id'] = $normalized;
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'sees_consumer_trips' => 'boolean',
            'status' => Status::class,
            'availability_status' => AvailabilityStatus::class,
            'background_check_status' => BackgroundCheckStatus::class,
            'drug_test_status' => DrugTestStatus::class,
            'verified_at' => 'datetime',
            'license_issue_date' => 'date',
            'license_expiry_date' => 'date',
            'background_check_date' => 'date',
            'drug_test_date' => 'date',
            'insurance_expiry_date' => 'date',
            'joined_at' => 'date',
            'last_active_at' => 'datetime',
            'location_updated_at' => 'datetime',
            'rating' => 'decimal:2',
            'total_earnings' => 'decimal:2',
            'current_lat' => 'decimal:8',
            'current_lng' => 'decimal:8',
        ];
    }

    /**
     * Get the user that owns the driver profile.
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Get the organization this driver belongs to.
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    /**
     * Get the user who verified this driver.
     */
    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    /**
     * Get the governorate for this driver.
     */
    public function governorate(): BelongsTo
    {
        return $this->belongsTo(Governorate::class);
    }

    /**
     * Get all ratings for this driver.
     */
    public function ratings(): HasMany
    {
        return $this->hasMany(TripRating::class, 'rated_driver_id');
    }

    /**
     * Get the documents for this driver.
     */
    public function documents(): HasMany
    {
        return $this->hasMany(DriverDocument::class);
    }

    /**
     * Get only verified documents for this driver.
     */
    public function verifiedDocuments(): HasMany
    {
        return $this->hasMany(DriverDocument::class)
            ->where('verification_status', \App\Enums\Document\VerificationStatus::Verified->value);
    }

    /**
     * Get only pending documents for this driver.
     */
    public function pendingDocuments(): HasMany
    {
        return $this->hasMany(DriverDocument::class)
            ->where('verification_status', \App\Enums\Document\VerificationStatus::Pending->value);
    }

    /**
     * Get the vehicles for this driver.
     */
    public function vehicles(): HasMany
    {
        return $this->hasMany(Vehicle::class);
    }

    /**
     * Get only active vehicles for this driver.
     */
    public function activeVehicles(): HasMany
    {
        return $this->hasMany(Vehicle::class)->where('status', \App\Enums\Vehicle\Status::Active->value);
    }

    /**
     * Get only verified vehicles for this driver.
     */
    public function verifiedVehicles(): HasMany
    {
        return $this->hasMany(Vehicle::class)->where('verification_status', \App\Enums\Vehicle\VerificationStatus::Verified->value);
    }

    /**
     * Get the primary vehicle for this driver.
     */
    public function primaryVehicle(): HasOne
    {
        return $this->hasOne(Vehicle::class)->where('is_primary', true);
    }

    /**
     * Check if the driver is verified.
     */
    public function isVerified(): bool
    {
        return $this->status === Status::Verified;
    }

    /**
     * Check if the driver is available.
     */
    public function isAvailable(): bool
    {
        return $this->availability_status === AvailabilityStatus::Available;
    }

    /**
     * Check if the driver is online (available or busy).
     */
    public function isOnline(): bool
    {
        return in_array($this->availability_status, [
            AvailabilityStatus::Available,
            AvailabilityStatus::Busy,
        ], true);
    }

    /**
     * Check if background check is passed.
     */
    public function hasPassedBackgroundCheck(): bool
    {
        return $this->background_check_status === BackgroundCheckStatus::Passed;
    }

    /**
     * Check if drug test is passed.
     */
    public function hasPassedDrugTest(): bool
    {
        return $this->drug_test_status === DrugTestStatus::Passed;
    }

    /**
     * Check if all documents are verified.
     */
    public function hasAllDocumentsVerified(): bool
    {
        // Load documents if not already loaded
        $this->loadMissing('documents');

        // If driver has no documents, return true (allows verification)
        if ($this->documents->isEmpty()) {
            return true;
        }

        // Check if all documents are verified
        return $this->documents->every(function ($document) {
            return $document->verification_status?->value === 'verified';
        });
    }

    /**
     * Get unverified documents.
     *
     * @return \Illuminate\Database\Eloquent\Collection
     */
    public function getUnverifiedDocuments()
    {
        $this->loadMissing('documents');

        return $this->documents->filter(function ($document) {
            return $document->verification_status?->value !== 'verified';
        });
    }

    /**
     * Scope a query to only include active drivers (verified drivers).
     */
    public function scopeActive($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Verified->value);
    }

    /**
     * Scope a query to only include verified drivers.
     */
    public function scopeVerified($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Verified->value);
    }

    /**
     * Scope a query to only include available drivers.
     */
    public function scopeAvailable($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('availability_status', AvailabilityStatus::Available->value);
    }

    /**
     * Scope a query to only include online drivers (available or busy).
     */
    public function scopeOnline($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->whereIn('availability_status', [
            AvailabilityStatus::Available->value,
            AvailabilityStatus::Busy->value,
        ]);
    }

    /**
     * Scope a query to filter by status.
     */
    public function scopeStatus($query, Status $status): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', $status->value);
    }

    /**
     * Scope a query to only include drivers with all documents verified.
     */
    public function scopeWithVerifiedDocuments($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->whereHas('documents', function ($q) {
            $q->where('verification_status', '!=', 'verified');
        }, '=', 0);
    }

    /**
     * Get the wallet for this driver.
     */
    public function wallet(): HasOne
    {
        return $this->hasOne(DriverWallet::class);
    }

    /**
     * Whether this driver may see/act on B2C trips (organization_id null on trip).
     * Independent drivers (no fleet) always may; fleet drivers follow organization policy.
     */
    public function maySeeConsumerTrips(): bool
    {
        if ($this->organization_id === null) {
            return true;
        }

        return (bool) $this->sees_consumer_trips;
    }

    /**
     * Get all transactions for this driver.
     */
    public function transactions(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }
}
