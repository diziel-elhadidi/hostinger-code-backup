<?php

use App\Enums\Coupon\ApplicableTo;
use App\Enums\Coupon\Type as CouponType;
use App\Enums\Transaction\Status;
use App\Enums\Trip\Status as TripStatus;
use App\Enums\UserType;
use App\Models\Coupon;
use App\Models\Transaction;
use App\Models\Trip;
use App\Models\User;
use App\Services\Payment\CouponService;

uses(\Illuminate\Foundation\Testing\RefreshDatabase::class);

beforeEach(function () {
    $this->couponService = app(CouponService::class);
});

// ==================== Coupon Application Tests ====================

test('applies coupon to trip successfully', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
        'final_price' => 100.00,
        'status' => TripStatus::Pending,
    ]);
    $coupon = Coupon::factory()->percentage(10)->active()->create();

    $result = $this->couponService->applyCoupon($trip, $coupon->code);

    expect($result['discount_amount'])->toBe(10.00)
        ->and($result['final_price'])->toBe(90.00)
        ->and($trip->fresh()->final_price)->toBe(90.00)
        ->and($trip->fresh()->coupon_id)->toBe($coupon->id);
});

test('updates existing pending transaction when coupon applied after transaction creation', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
        'final_price' => 100.00,
        'status' => TripStatus::Accepted,
    ]);
    $transaction = Transaction::factory()->pending()->create([
        'trip_id' => $trip->id,
        'amount' => 100.00,
        'final_amount' => 100.00,
        'discount_amount' => 0,
    ]);
    $coupon = Coupon::factory()->percentage(20)->active()->create();

    $this->couponService->applyCoupon($trip, $coupon->code);

    $transaction->refresh();
    expect($transaction->final_amount)->toBe(80.00)
        ->and($transaction->discount_amount)->toBe(20.00)
        ->and($transaction->coupon_id)->toBe($coupon->id)
        ->and($trip->fresh()->final_price)->toBe(80.00);
});

test('updates existing processing transaction when coupon applied', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
        'final_price' => 100.00,
        'status' => TripStatus::Accepted,
    ]);
    $transaction = Transaction::factory()->create([
        'trip_id' => $trip->id,
        'status' => Status::Processing,
        'amount' => 100.00,
        'final_amount' => 100.00,
    ]);
    $coupon = Coupon::factory()->fixedAmount(15.00)->active()->create();

    $this->couponService->applyCoupon($trip, $coupon->code);

    expect($transaction->fresh()->final_amount)->toBe(85.00)
        ->and($transaction->fresh()->discount_amount)->toBe(15.00);
});

test('does not update completed transaction when coupon applied', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
        'final_price' => 100.00,
        'status' => TripStatus::Accepted,
    ]);
    $transaction = Transaction::factory()->create([
        'trip_id' => $trip->id,
        'status' => Status::Completed,
        'amount' => 100.00,
        'final_amount' => 100.00,
    ]);
    $coupon = Coupon::factory()->create([
        'type' => CouponType::Percentage,
        'discount_percentage' => 10,
        'is_active' => true,
    ]);

    $this->couponService->applyCoupon($trip, $coupon->code);

    // Transaction should not be updated
    expect($transaction->fresh()->final_amount)->toBe(100.00)
        ->and($transaction->fresh()->discount_amount)->toBe(0);
    // But trip should be updated
    expect($trip->fresh()->final_price)->toBe(90.00);
});

test('prevents applying coupon that exceeds base price', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 50.00,
        'final_price' => 50.00,
        'status' => TripStatus::Pending,
    ]);
    $coupon = Coupon::factory()->create([
        'type' => CouponType::Fixed,
        'discount_amount' => 60.00, // Exceeds base price
        'is_active' => true,
    ]);

    expect(fn () => $this->couponService->applyCoupon($trip, $coupon->code))
        ->toThrow(\App\Exceptions\Payment\CouponNotApplicableException::class);
});

test('prevents applying coupon that results in zero final price', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 50.00,
        'final_price' => 50.00,
        'status' => TripStatus::Pending,
    ]);
    $coupon = Coupon::factory()->create([
        'type' => CouponType::Fixed,
        'discount_amount' => 50.00, // Exactly equals base price
        'is_active' => true,
    ]);

    expect(fn () => $this->couponService->applyCoupon($trip, $coupon->code))
        ->toThrow(\App\Exceptions\Payment\CouponNotApplicableException::class);
});

test('validates coupon before applying', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
        'status' => TripStatus::Pending,
    ]);
    $coupon = Coupon::factory()->create([
        'is_active' => false, // Inactive coupon
    ]);

    expect(fn () => $this->couponService->applyCoupon($trip, $coupon->code))
        ->toThrow(\App\Exceptions\Payment\CouponExpiredException::class);
});

test('validates minimum order amount', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 50.00, // Below minimum
        'status' => TripStatus::Pending,
    ]);
    $coupon = Coupon::factory()->create([
        'min_order_amount' => 100.00,
        'is_active' => true,
    ]);

    expect(fn () => $this->couponService->applyCoupon($trip, $coupon->code))
        ->toThrow(\App\Exceptions\Payment\CouponMinimumAmountException::class);
});

test('validates vehicle type applicability', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
        'vehicle_type_id' => 1,
        'status' => TripStatus::Pending,
    ]);
    $coupon = Coupon::factory()->create([
        'applicable_to' => ApplicableTo::SpecificVehicleTypes,
        'vehicle_types' => [2, 3], // Different vehicle types
        'is_active' => true,
    ]);

    expect(fn () => $this->couponService->applyCoupon($trip, $coupon->code))
        ->toThrow(\App\Exceptions\Payment\CouponNotApplicableException::class);
});

test('validates user usage limit', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
        'status' => TripStatus::Pending,
    ]);
    $coupon = Coupon::factory()->create([
        'user_limit' => 1,
        'is_active' => true,
    ]);

    // Use coupon once
    $trip2 = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
    ]);
    $this->couponService->applyCoupon($trip2, $coupon->code);

    // Try to use again - should fail
    expect(fn () => $this->couponService->applyCoupon($trip, $coupon->code))
        ->toThrow(\App\Exceptions\Payment\CouponUsageLimitExceededException::class);
});
