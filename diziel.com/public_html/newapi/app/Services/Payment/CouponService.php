<?php

namespace App\Services\Payment;

use App\Enums\Coupon\ApplicableTo;
use App\Exceptions\Payment\CouponExpiredException;
use App\Exceptions\Payment\CouponMinimumAmountException;
use App\Exceptions\Payment\CouponNotApplicableException;
use App\Exceptions\Payment\CouponNotFoundException;
use App\Exceptions\Payment\CouponUsageLimitExceededException;
use App\Models\Coupon;
use App\Models\Order;
use App\Models\Trip;
use App\Models\User;
use App\Models\UserCouponUsage;
use App\Traits\AppliesFilters;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class CouponService
{
    use AppliesFilters;
    use HandlesPagination;

    /**
     * Validate a coupon code for a trip.
     *
     * @throws CouponNotFoundException
     * @throws CouponExpiredException
     * @throws CouponUsageLimitExceededException
     * @throws CouponMinimumAmountException
     * @throws CouponNotApplicableException
     */
    public function validateCoupon(string $code, float $tripAmount, ?int $vehicleTypeId = null, ?User $user = null): Coupon
    {
        $coupon = Coupon::byCode($code)->first();

        if (! $coupon) {
            throw new CouponNotFoundException();
        }

        if ($coupon->applicable_to === ApplicableTo::Store) {
            throw new CouponNotApplicableException(trans('messages.coupon_not_applicable_trips'));
        }

        if (! $coupon->isValid()) {
            if (! $coupon->is_active) {
                throw new CouponExpiredException(trans('messages.coupon_not_active'));
            }

            if (now()->lt($coupon->valid_from) || now()->gt($coupon->valid_until)) {
                throw new CouponExpiredException(trans('messages.coupon_expired_or_not_valid'));
            }

            if ($coupon->usage_limit && $coupon->used_count >= $coupon->usage_limit) {
                throw new CouponUsageLimitExceededException(trans('messages.coupon_usage_limit_reached'));
            }
        }

        // Check minimum order amount
        if ($coupon->min_order_amount && $tripAmount < $coupon->min_order_amount) {
            throw new CouponMinimumAmountException(
                trans('messages.coupon_minimum_amount_required', ['amount' => $coupon->min_order_amount])
            );
        }

        // Check vehicle type applicability
        if ($coupon->applicable_to === ApplicableTo::SpecificVehicleTypes) {
            if (! $coupon->vehicle_types || ! in_array($vehicleTypeId, $coupon->vehicle_types)) {
                throw new CouponNotApplicableException(trans('messages.coupon_not_applicable_vehicle_type'));
            }
        }

        // Check user usage limit
        if ($user) {
            $userUsageCount = $coupon->usages()
                ->where('user_id', $user->id)
                ->count();

            if ($userUsageCount >= $coupon->user_limit) {
                throw new CouponUsageLimitExceededException(trans('messages.coupon_user_limit_reached'));
            }
        }

        return $coupon;
    }

    /**
     * Validate a coupon for the product store (cart / checkout).
     *
     * @throws CouponNotFoundException
     * @throws CouponExpiredException
     * @throws CouponUsageLimitExceededException
     * @throws CouponMinimumAmountException
     * @throws CouponNotApplicableException
     */
    public function validateCouponForStore(string $code, float $cartSubtotal, ?User $user = null, bool $enforceMinimumAmount = true): Coupon
    {
        $coupon = Coupon::byCode($code)->first();

        if (! $coupon) {
            throw new CouponNotFoundException;
        }

        if ($coupon->applicable_to === ApplicableTo::SpecificVehicleTypes) {
            throw new CouponNotApplicableException(trans('messages.coupon_not_applicable_store'));
        }

        if (! $coupon->isValid()) {
            if (! $coupon->is_active) {
                throw new CouponExpiredException(trans('messages.coupon_not_active'));
            }

            if (now()->lt($coupon->valid_from) || now()->gt($coupon->valid_until)) {
                throw new CouponExpiredException(trans('messages.coupon_expired_or_not_valid'));
            }

            if ($coupon->usage_limit && $coupon->used_count >= $coupon->usage_limit) {
                throw new CouponUsageLimitExceededException(trans('messages.coupon_usage_limit_reached'));
            }
        }

        if ($enforceMinimumAmount && $coupon->min_order_amount && $cartSubtotal < $coupon->min_order_amount) {
            throw new CouponMinimumAmountException(
                trans('messages.coupon_minimum_amount_required', ['amount' => $coupon->min_order_amount])
            );
        }

        if ($user) {
            $userUsageCount = $coupon->usages()
                ->where('user_id', $user->id)
                ->count();

            if ($userUsageCount >= $coupon->user_limit) {
                throw new CouponUsageLimitExceededException(trans('messages.coupon_user_limit_reached'));
            }
        }

        return $coupon;
    }

    /**
     * Apply a coupon to a trip.
     *
     * @throws CouponNotFoundException
     * @throws CouponExpiredException
     * @throws CouponUsageLimitExceededException
     * @throws CouponMinimumAmountException
     * @throws CouponNotApplicableException
     */
    public function applyCoupon(Trip $trip, string $code): array
    {
        $gross = (float) $trip->billingListWholeAmount();

        $coupon = $this->validateCoupon($code, $gross, $trip->vehicle_type_id, $trip->user);

        $discountAmount = $coupon->calculateDiscount($gross);
        $finalPrice = max(0, $gross - $discountAmount);

        // Validate that discount doesn't exceed base price
        if ($finalPrice <= 0) {
            throw new CouponNotApplicableException('Discount exceeds trip price. Final amount cannot be zero or negative.');
        }

        // Update trip
        $trip->update([
            'coupon_id' => $coupon->id,
            'discount_amount' => $discountAmount,
            'final_price' => $finalPrice,
        ]);

        // Update existing transaction if it exists and is still pending/processing
        // This ensures transaction reflects the discount when coupon is applied after transaction creation
        $transaction = $trip->primaryTransaction;
        if ($transaction && in_array($transaction->status, [\App\Enums\Transaction\Status::Pending, \App\Enums\Transaction\Status::Processing])) {
            $oldFinalAmount = $transaction->final_amount;
            
            $transaction->update([
                'coupon_id' => $coupon->id,
                'discount_amount' => $discountAmount,
                'final_amount' => $finalPrice,
            ]);

            // Log transaction update for audit trail
            Log::info('Transaction updated due to coupon application', [
                'transaction_id' => $transaction->id,
                'trip_id' => $trip->id,
                'coupon_id' => $coupon->id,
                'old_final_amount' => $oldFinalAmount,
                'new_final_amount' => $finalPrice,
                'discount_amount' => $discountAmount,
            ]);
        }

        return [
            'coupon' => $coupon,
            'discount_amount' => $discountAmount,
            'final_price' => $finalPrice,
            'original_price' => $gross,
        ];
    }

    /**
     * Calculate discount amount for a coupon.
     */
    public function calculateDiscount(Coupon $coupon, float $amount): float
    {
        return $coupon->calculateDiscount($amount);
    }

    /**
     * Record coupon usage.
     */
    public function recordUsage(User $user, Coupon $coupon, Trip $trip, float $discount): UserCouponUsage
    {
        return DB::transaction(function () use ($user, $coupon, $trip, $discount) {
            $usage = UserCouponUsage::create([
                'user_id' => $user->id,
                'coupon_id' => $coupon->id,
                'trip_id' => $trip->id,
                'discount_amount' => $discount,
                'used_at' => now(),
            ]);

            // Increment coupon usage count
            $coupon->increment('used_count');

            return $usage;
        });
    }

    /**
     * Record coupon usage for a store order (increments coupon used_count).
     */
    public function recordOrderUsage(User $user, Coupon $coupon, Order $order, float $discount): UserCouponUsage
    {
        return DB::transaction(function () use ($user, $coupon, $order, $discount) {
            $usage = UserCouponUsage::create([
                'user_id' => $user->id,
                'coupon_id' => $coupon->id,
                'order_id' => $order->id,
                'trip_id' => null,
                'discount_amount' => $discount,
                'used_at' => now(),
            ]);

            $coupon->increment('used_count');

            return $usage;
        });
    }

    /**
     * Get available coupons.
     */
    public function getAvailableCoupons(?int $vehicleTypeId = null): Collection
    {
        $query = Coupon::active();

        if ($vehicleTypeId) {
            $query->where(function ($q) use ($vehicleTypeId) {
                $q->where('applicable_to', ApplicableTo::All->value)
                    ->orWhere(function ($q2) use ($vehicleTypeId) {
                        $q2->where('applicable_to', ApplicableTo::SpecificVehicleTypes->value)
                            ->whereJsonContains('vehicle_types', $vehicleTypeId);
                    });
            });
        }

        return $query->orderBy('created_at', 'desc')->get();
    }

    /**
     * Get all coupons with pagination (admin).
     */
    public function getAll(?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = Coupon::query()->with(['creator']);

        // Apply filters
        $this->applyFilters($query);

        return $query->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Apply filters to the query.
     */
    private function applyFilters($query): void
    {
        $this->applyLikeFilter($query, 'code');
        $this->applyExactFilter($query, 'type');
        $this->applyExactFilter($query, 'is_active');
        $this->applyExactFilter($query, 'applicable_to');
    }

    /**
     * Get a coupon by ID.
     *
     * @throws CouponNotFoundException
     */
    public function getById(int $id): Coupon
    {
        $coupon = Coupon::with(['creator', 'usages'])->find($id);

        if (! $coupon) {
            throw new CouponNotFoundException;
        }

        return $coupon;
    }

    /**
     * Create a new coupon.
     */
    public function create(array $data): Coupon
    {
        return DB::transaction(function () use ($data) {
            return Coupon::create($data);
        });
    }

    /**
     * Update a coupon.
     */
    public function update(Coupon $coupon, array $data): Coupon
    {
        return DB::transaction(function () use ($coupon, $data) {
            $coupon->update($data);
            $coupon->refresh();

            return $coupon;
        });
    }

    /**
     * Delete a coupon.
     */
    public function delete(Coupon $coupon): bool
    {
        return DB::transaction(function () use ($coupon) {
            return $coupon->delete();
        });
    }

    /**
     * Get coupon usage statistics.
     */
    public function getUsageStats(Coupon $coupon): array
    {
        return [
            'total_usages' => $coupon->used_count,
            'usage_limit' => $coupon->usage_limit,
            'remaining_usages' => $coupon->usage_limit ? max(0, $coupon->usage_limit - $coupon->used_count) : null,
            'unique_users' => $coupon->usages()->distinct('user_id')->count(),
            'recent_usages' => $coupon->usages()->with(['user', 'trip'])->latest()->limit(10)->get(),
        ];
    }
}
