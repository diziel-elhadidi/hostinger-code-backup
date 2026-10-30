<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TripMessage extends Model
{
    /** @use HasFactory<\Database\Factories\TripMessageFactory> */
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'trip_id',
        'sender_id',
        'message',
        'attachment_url',
        'attachment_type',
        'is_read',
        'read_at',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_read' => 'boolean',
            'read_at' => 'datetime',
        ];
    }

    /**
     * Get the trip that this message belongs to.
     */
    public function trip(): BelongsTo
    {
        return $this->belongsTo(Trip::class);
    }

    /**
     * Get the user who sent this message.
     */
    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sender_id');
    }

    /**
     * Mark the message as read.
     */
    public function markAsRead(): bool
    {
        if ($this->is_read) {
            return false;
        }

        return $this->update([
            'is_read' => true,
            'read_at' => now(),
        ]);
    }

    /**
     * Scope a query to only include unread messages.
     */
    public function scopeUnread($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('is_read', false);
    }

    /**
     * Scope a query to only include read messages.
     */
    public function scopeRead($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('is_read', true);
    }

    /**
     * Scope a query to filter by trip.
     */
    public function scopeForTrip($query, Trip $trip): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('trip_id', $trip->id);
    }

    /**
     * Scope a query to filter by sender.
     */
    public function scopeBySender($query, User $sender): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('sender_id', $sender->id);
    }
}
