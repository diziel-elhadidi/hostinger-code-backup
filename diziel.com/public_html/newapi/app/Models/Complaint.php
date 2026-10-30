<?php

namespace App\Models;

use App\Enums\Complaint\Status;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Support\Carbon;

class Complaint extends Model
{
    /** @use HasFactory<\Database\Factories\ComplaintFactory> */
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'user_id',
        'complaintable_type',
        'complaintable_id',
        'subject',
        'description',
        'status',
        'resolved_at',
        'resolved_by',
        'resolution_notes',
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
            'resolved_at' => 'datetime',
        ];
    }

    /**
     * Get the user that created the complaint.
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Get the user who resolved the complaint.
     */
    public function resolver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resolved_by');
    }

    /**
     * Get the parent complaintable model (Trip, Driver, User, or null).
     */
    public function complaintable(): MorphTo
    {
        return $this->morphTo();
    }

    /**
     * Check if the complaint is pending.
     */
    public function isPending(): bool
    {
        return $this->status === Status::Pending;
    }

    /**
     * Check if the complaint is resolved.
     */
    public function isResolved(): bool
    {
        return $this->status === Status::Resolved;
    }

    /**
     * Check if the complaint can be resolved.
     */
    public function canBeResolved(): bool
    {
        return $this->status === Status::Pending;
    }

    /**
     * Organization linked via the complained-about entity (Trip / Driver / User with organization_id).
     * Null for general complaints or entities not tied to a fleet.
     */
    public function tiedOrganizationId(): ?int
    {
        if ($this->complaintable_id === null || $this->complaintable_type === null) {
            return null;
        }

        $entity = $this->relationLoaded('complaintable')
            ? $this->complaintable
            : $this->complaintable()->first();

        if ($entity === null) {
            return null;
        }

        if (! isset($entity->organization_id) || $entity->organization_id === null) {
            return null;
        }

        return (int) $entity->organization_id;
    }

    /**
     * When platform (SuperAdmin) may resolve: if the complaint is not tied to a fleet
     * ({@see tiedOrganizationId()} null), Dizel waits until created_at + 24h. If tied to an org,
     * SuperAdmin may resolve immediately; the organization may resolve anytime (same org).
     */
    public function platformResolveAvailableAt(): ?Carbon
    {
        if ($this->tiedOrganizationId() !== null) {
            return null;
        }

        return $this->created_at?->copy()->addHours(24);
    }

    /**
     * Whether the given user may call resolve on this complaint right now.
     */
    public function userCanResolve(User $user): bool
    {
        if (! $this->isPending()) {
            return false;
        }

        if ($user->isSuperAdmin()) {
            $until = $this->platformResolveAvailableAt();

            return $until === null || now()->greaterThanOrEqualTo($until);
        }

        if ($user->isOrganizationStaff() && $user->hasPermission('complaints.resolve')) {
            $tied = $this->tiedOrganizationId();

            return $tied !== null && (int) $tied === (int) $user->organization_id;
        }

        return false;
    }

    /**
     * Scope a query to only include pending complaints.
     */
    public function scopePending($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Pending->value);
    }

    /**
     * Scope a query to only include resolved complaints.
     */
    public function scopeResolved($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('status', Status::Resolved->value);
    }

    /**
     * Scope a query to only include complaints for a specific user.
     */
    public function scopeForUser($query, User $user): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('user_id', $user->id);
    }

    /**
     * Tenant dashboard: complaints filed by org users or about trips/drivers/users in the org.
     * Matches the pattern used by {@see \App\Traits\BelongsToOrganization::scopeForOrganizationOrPlatform} on other models.
     */
    public function scopeForOrganizationOrPlatform(Builder $query, ?int $organizationId): Builder
    {
        if ($organizationId === null) {
            return $query;
        }

        return $query->where(function (Builder $q) use ($organizationId) {
            $q->whereHas('user', fn (Builder $uq) => $uq->where('organization_id', $organizationId))
                ->orWhereHasMorph(
                    'complaintable',
                    [Trip::class, Driver::class, User::class],
                    fn (Builder $relatedQuery) => $relatedQuery->where('organization_id', $organizationId)
                );
        });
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
}

