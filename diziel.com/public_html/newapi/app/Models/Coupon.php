<?php

namespace App\Models;

use App\Enums\Coupon\ApplicableTo;
use App\Enums\Coupon\Type;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Coupon extends Model
{
    /** @use HasFactory<\Database\Factories\CouponFactory> */
    use HasFactory;
    use \App\Traits\BelongsToOrganization;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'code',
        'type',
        'value',
        'min_order_amount',
        'max_discount',
        'usage_limit',
        'used_count',
        'user_limit',
        'valid_from',
        'valid_until',
        'is_active',
        'applicable_to',
        'vehicle_types',
        'description',
        'created_by',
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
            'value' => 'decimal:2',
            'min_order_amount' => 'decimal:2',
            'max_discount' => 'decimal:2',
            'valid_from' => 'datetime',
            'valid_until' => 'datetime',
            'is_active' => 'boolean',
            'applicable_to' => ApplicableTo::class,
            'vehicle_types' => 'array',
        ];
    }

    /**
     * Get the organization this coupon belongs to.
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    /**
     * Get the user who created this coupon.
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * Get all usages of this coupon.
     */
    public function usages(): HasMany
    {
        return $this->hasMany(UserCouponUsage::class);
    }

    /**
     * Check if the coupon is valid.
     */
    public function isValid(): bool
    {
        if (! $this->is_active) {
            return false;
        }

        if (now()->lt($this->valid_from) || now()->gt($this->valid_until)) {
            return false;
        }

        if ($this->usage_limit && $this->used_count >= $this->usage_limit) {
            return false;
        }

        return true;
    }

    /**
     * Check if the coupon can be used by a specific user.
     */
    public function canBeUsedBy(User $user, float $tripAmount, ?int $vehicleTypeId = null): bool
    {
        if (! $this->isValid()) {
            return false;
        }

        // Check minimum order amount
        if ($this->min_order_amount && $tripAmount < $this->min_order_amount) {
            return false;
        }

        // Check vehicle type applicability
        if ($this->applicable_to === ApplicableTo::SpecificVehicleTypes) {
            if (! $this->vehicle_types || ! in_array($vehicleTypeId, $this->vehicle_types)) {
                return false;
            }
        }

        // Check user usage limit
        $userUsageCount = $this->usages()
            ->where('user_id', $user->id)
            ->count();

        if ($userUsageCount >= $this->user_limit) {
            return false;
        }

        return true;
    }

    /**
     * Calculate discount amount for a given trip amount.
     */
    public function calculateDiscount(float $tripAmount): float
    {
        if ($this->type === Type::Percentage) {
            $discount = ($tripAmount * $this->value) / 100;

            // Apply max discount if set
            if ($this->max_discount && $discount > $this->max_discount) {
                $discount = $this->max_discount;
            }

            return min($discount, $tripAmount);
        }

        // Fixed amount
        return min($this->value, $tripAmount);
    }

    /**
     * Scope a query to only include active coupons.
     */
    public function scopeActive($query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('is_active', true)
            ->where('valid_from', '<=', now())
            ->where('valid_until', '>=', now());
    }

    /**
     * Scope a query to filter by code.
     */
    public function scopeByCode($query, string $code): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where('code', $code);
    }
}
