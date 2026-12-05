<?php

namespace App\Models;

use App\Enums\Document\Category;
use App\Enums\Document\Type;
use App\Enums\Document\VerificationStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class DriverDocument extends Model
{
    /** @use HasFactory<\Database\Factories\DriverDocumentFactory> */
    use HasFactory, SoftDeletes;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        // Relationships
        'driver_id',
        'verified_by',

        // Type & Category
        'type',
        'category',

        // File info
        'name',
        'path',
        'disk',
        'original_name',
        'size',
        'mime_type',

        // Document details
        'document_number',
        'issue_date',
        'expiry_date',
        'issuing_authority',

        // Verification
        'verification_status',
        'verified_at',
        'rejection_reason',

        // Flags
        'is_required',
        'is_sensitive',

        // Metadata
        'metadata',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'type' => Type::class,
            'category' => Category::class,
            'verification_status' => VerificationStatus::class,
            'verified_at' => 'datetime',
            'issue_date' => 'date',
            'expiry_date' => 'date',
            'is_required' => 'boolean',
            'is_sensitive' => 'boolean',
            'metadata' => 'array',
            'deleted_at' => 'datetime',
        ];
    }

    /**
     * Get the driver that owns this document.
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    /**
     * Get the user who verified this document.
     */
    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    /**
     * Check if the document is verified.
     */
    public function isVerified(): bool
    {
        return $this->verification_status === VerificationStatus::Verified;
    }

    /**
     * Check if the document is expired.
     */
    public function isExpired(): bool
    {
        return $this->expiry_date?->isPast() ?? false;
    }

    /**
     * Check if the document is pending verification.
     */
    public function isPending(): bool
    {
        return $this->verification_status === VerificationStatus::Pending;
    }

    /**
     * Check if the document is rejected.
     */
    public function isRejected(): bool
    {
        return $this->verification_status === VerificationStatus::Rejected;
    }

    /**
     * Scope a query to only include verified documents.
     */
    public function scopeVerified($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('verification_status', VerificationStatus::Verified->value);
    }

    /**
     * Scope a query to only include pending documents.
     */
    public function scopePending($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('verification_status', VerificationStatus::Pending->value);
    }

    /**
     * Scope a query to filter by type.
     */
    public function scopeType($query, Type $type): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('type', $type->value);
    }

    /**
     * Scope a query to filter by category.
     */
    public function scopeCategory($query, Category $category): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('category', $category->value);
    }

    /**
     * Scope a query to only include expired documents.
     */
    public function scopeExpired($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('expiry_date', '<', now());
    }

    /**
     * Scope a query to only include required documents.
     */
    public function scopeRequired($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('is_required', true);
    }
}
