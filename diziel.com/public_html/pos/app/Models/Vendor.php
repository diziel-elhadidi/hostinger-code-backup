<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Vendor extends Model
{
    use HasFactory, HasUlids, SoftDeletes;

    protected $fillable = [
        'name',
        'logo_url',
        'store_name',
        'store_description',
        'is_store_active',
        'meta_title',
        'meta_description',
        'about_title',
        'about_content',
        'contact_phone',
        'contact_email',
        'contact_address',
        'primary_color',
        'secondary_color',
        'theme_mode',
        'branding_domain',
        'slug',
        'plan_id',
        'subscription_status',
        'plan_expires_at',
        'trial_ends_at',
        'max_branches',
        'max_users',
        'max_products',
        'billing_email',
        'phone',
        'country',
        'status',
        'notes',
        'timezone',
        'currency',
        'default_order_status',
        'avg_prep_minutes',
        'store_theme',
        'is_active',
        'allowed_permissions',
        'reservations_enabled',
        'reservation_slot_interval',
        'reservation_preparation_buffer',
        'reservation_lead_time_hours',
        'reservation_max_future_days',
        'reservation_auto_confirm',
        'reservation_allow_cancellation',
        'reservation_require_phone',
        'reservation_require_email',
    ];

    protected function casts(): array
    {
        return [
            'is_active'                       => 'boolean',
            'is_store_active'                => 'boolean',
            'reservations_enabled'           => 'boolean',
            'reservation_auto_confirm'       => 'boolean',
            'reservation_allow_cancellation' => 'boolean',
            'reservation_require_phone'      => 'boolean',
            'reservation_require_email'      => 'boolean',
            'reservation_slot_interval'      => 'integer',
            'reservation_preparation_buffer' => 'integer',
            'reservation_lead_time_hours'    => 'integer',
            'reservation_max_future_days'    => 'integer',
            'plan_expires_at'                => 'datetime',
            'trial_ends_at'        => 'datetime',
            'allowed_permissions'  => 'array',
        ];
    }

    public function plan(): BelongsTo
    {
        return $this->belongsTo(Plan::class);
    }

    // ── Subscription relationships ─────────────────────────────────────────────

    public function subscriptions(): HasMany
    {
        return $this->hasMany(Subscription::class)->orderByDesc('created_at');
    }

    /** The most recent subscription that is still in an active/trial state. */
    public function activeSubscription(): HasOne
    {
        return $this->hasOne(Subscription::class)
            ->whereIn('status', ['active', 'trial'])
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->latestOfMany();
    }

    /** Latest subscription regardless of status — used for display. */
    public function latestSubscription(): HasOne
    {
        return $this->hasOne(Subscription::class)->latestOfMany();
    }

    // ── Limit helpers ──────────────────────────────────────────────────────────

    public function productLimit(): ?int
    {
        $plan = $this->activeSubscription?->plan ?? $this->plan;
        return $plan?->max_products ?? $this->max_products;
    }

    public function userLimit(): ?int
    {
        $plan = $this->activeSubscription?->plan ?? $this->plan;
        return $plan?->max_users ?? $this->max_users;
    }

    public function branchLimit(): ?int
    {
        $plan = $this->activeSubscription?->plan ?? $this->plan;
        return $plan?->max_branches ?? $this->max_branches;
    }

    // ── Other relationships ────────────────────────────────────────────────────

    public function branches(): HasMany
    {
        return $this->hasMany(Branch::class);
    }

    public function devices(): HasMany
    {
        return $this->hasMany(Device::class);
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    public function roles(): HasMany
    {
        return $this->hasMany(Role::class);
    }

    public function customers(): HasMany
    {
        return $this->hasMany(Customer::class);
    }

    public function categories(): HasMany
    {
        return $this->hasMany(Category::class);
    }

    public function products(): HasMany
    {
        return $this->hasMany(Product::class);
    }

    public function menu(): HasOne
    {
        return $this->hasOne(VendorMenu::class);
    }

    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }

    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    public function billingPayments(): HasMany
    {
        return $this->hasMany(BillingPayment::class);
    }

    public function refunds(): HasMany
    {
        return $this->hasMany(Refund::class);
    }

    public function suppliers(): HasMany
    {
        return $this->hasMany(Supplier::class);
    }

    public function purchases(): HasMany
    {
        return $this->hasMany(Purchase::class);
    }

    public function shifts(): HasMany
    {
        return $this->hasMany(Shift::class);
    }

    public function expenses(): HasMany
    {
        return $this->hasMany(Expense::class);
    }

    public function auditLogs(): HasMany
    {
        return $this->hasMany(AuditLog::class);
    }

    public function features(): BelongsToMany
    {
        return $this->belongsToMany(Feature::class, 'vendor_features', 'vendor_id', 'feature_key', 'id', 'key')
            ->withTimestamps();
    }

    public function hasFeature(string $featureKey): bool
    {
        $keys = $this->features()->pluck('features.key');
        if ($keys->isEmpty()) {
            // Backward-compatible default: no rows means no feature restrictions yet.
            return true;
        }

        return $keys->contains($featureKey);
    }

    /**
     * Account lifecycle: active | suspended | inactive (distinct from subscription_status).
     */
    public function effectiveAccountStatus(): string
    {
        $raw = $this->status;
        if (is_string($raw) && $raw !== '') {
            return $raw;
        }

        return $this->is_active ? 'active' : 'inactive';
    }

    public function isAccountActive(): bool
    {
        return $this->effectiveAccountStatus() === 'active';
    }
}
