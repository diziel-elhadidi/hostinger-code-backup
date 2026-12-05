<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Subscription extends Model
{
    use HasUlids;

    protected $fillable = [
        'vendor_id',
        'plan_id',
        'status',
        'starts_at',
        'expires_at',
        'created_by',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'starts_at'  => 'datetime',
            'expires_at' => 'datetime',
        ];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    public function plan(): BelongsTo
    {
        return $this->belongsTo(Plan::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function invoices(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    public function billingPayments(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(BillingPayment::class);
    }

    public function isAccessible(): bool
    {
        if (! in_array($this->status, ['active', 'trial'])) {
            return false;
        }

        return $this->expires_at === null || $this->expires_at->isFuture();
    }

    /**
     * Status for admin UI: expiry date overrides stored status (except cancelled / suspended).
     */
    public function effectiveDisplayStatus(): string
    {
        if (in_array($this->status, ['cancelled', 'suspended'], true)) {
            return $this->status;
        }

        if ($this->expires_at && $this->expires_at->isPast()) {
            return 'expired';
        }

        return $this->status;
    }

    /**
     * True when the subscription is still valid but ends within the next N days.
     */
    public function isExpiringSoon(int $days = 7): bool
    {
        if (in_array($this->effectiveDisplayStatus(), ['expired', 'cancelled', 'suspended'], true)) {
            return false;
        }

        if (! $this->expires_at?->isFuture()) {
            return false;
        }

        if (! in_array($this->status, ['active', 'trial'], true)) {
            return false;
        }

        return $this->expires_at->lte(now()->addDays($days));
    }
}
