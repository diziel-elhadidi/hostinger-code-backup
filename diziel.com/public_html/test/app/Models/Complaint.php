<?php

namespace App\Models;

use App\Enums\Complaint\Status;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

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

