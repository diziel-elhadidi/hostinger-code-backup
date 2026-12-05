<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Notification extends Model
{
    use HasFactory;
    use \App\Traits\BelongsToOrganization;

    protected $fillable = [
        'organization_id',
        'title',
        'body',
        'target_type',
        'target_user_id',
        'target_driver_id',
        'sent_count',
        'total_count',
        'data',
        'sent_by',
        'sent_at',
    ];

    protected function casts(): array
    {
        return [
            'data' => 'array',
            'sent_at' => 'datetime',
        ];
    }

    /**
     * Get the organization this notification belongs to.
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    /**
     * Get the user who sent the notification.
     */
    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sent_by');
    }

    /**
     * Get the target user (if target_type is 'user').
     */
    public function targetUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'target_user_id');
    }

    /**
     * Get the target driver (if target_type is 'driver').
     */
    public function targetDriver(): BelongsTo
    {
        return $this->belongsTo(Driver::class, 'target_driver_id');
    }

    /**
     * Get all recipients of this notification.
     */
    public function recipients(): HasMany
    {
        return $this->hasMany(NotificationRecipient::class);
    }
}
