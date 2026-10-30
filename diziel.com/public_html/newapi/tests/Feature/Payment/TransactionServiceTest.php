<?php

use App\Enums\Payment\Status as PaymentStatus;
use App\Enums\Transaction\Status;
use App\Enums\Transaction\Type;
use App\Enums\Trip\Status as TripStatus;
use App\Enums\UserType;
use App\Models\Coupon;
use App\Models\Driver;
use App\Models\Transaction;
use App\Models\Trip;
use App\Models\User;
use App\Services\Payment\TransactionService;

uses(\Illuminate\Foundation\Testing\RefreshDatabase::class);

beforeEach(function () {
    $this->transactionService = app(TransactionService::class);
});

// ==================== Transaction Creation Tests ====================

test('creates transaction with correct driver earnings from base price', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driver = Driver::factory()->create();
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
        'final_price' => 100.00,
        'status' => TripStatus::Accepted,
        'accepted_driver_id' => $driver->id,
    ]);

    $transaction = $this->transactionService->createPaymentTransaction($trip);

    expect($transaction->amount)->toBe(100.00)
        ->and($transaction->final_amount)->toBe(100.00)
        ->and($transaction->driver_earnings)->toBe(85.00) // 100 - 15% platform fee
        ->and($transaction->platform_fee_amount)->toBe(15.00)
        ->and($transaction->type)->toBe(Type::Payment)
        ->and($transaction->status)->toBe(Status::Pending);
});

test('creates transaction with coupon discount but driver earnings based on base price', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driver = Driver::factory()->create();
    $coupon = Coupon::factory()->percentage(10)->active()->create();
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
        'final_price' => 90.00, // 10% discount
        'status' => TripStatus::Accepted,
        'accepted_driver_id' => $driver->id,
    ]);

    $transaction = $this->transactionService->createPaymentTransaction($trip, $coupon);

    expect($transaction->amount)->toBe(100.00)
        ->and($transaction->final_amount)->toBe(90.00) // User pays discounted amount
        ->and($transaction->discount_amount)->toBe(10.00)
        ->and($transaction->driver_earnings)->toBe(85.00) // Still based on base_price
        ->and($transaction->platform_fee_amount)->toBe(15.00) // Still based on base_price
        ->and($transaction->coupon_id)->toBe($coupon->id);
});

// ==================== Refund Tests ====================

test('refunds full amount correctly with proportional driver refund', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driver = Driver::factory()->create();
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
        'final_price' => 90.00, // With coupon
        'status' => TripStatus::Completed,
        'accepted_driver_id' => $driver->id,
    ]);

    $transaction = Transaction::factory()->create([
        'trip_id' => $trip->id,
        'user_id' => $user->id,
        'driver_id' => $driver->id,
        'type' => Type::Payment,
        'status' => Status::Completed,
        'amount' => 100.00,
        'final_amount' => 90.00,
        'driver_earnings' => 85.00, // Based on base_price
        'platform_fee_amount' => 15.00,
    ]);

    $refundTransaction = $this->transactionService->refundTransaction($transaction, 90.00, 'Full refund');

    expect($refundTransaction->type)->toBe(Type::Refund)
        ->and($refundTransaction->final_amount)->toBe(90.00)
        ->and($refundTransaction->status)->toBe(Status::Completed)
        ->and($transaction->fresh()->status)->toBe(Status::Refunded)
        ->and($trip->fresh()->payment_status)->toBe(PaymentStatus::Refunded);
});

test('refunds partial amount correctly with proportional driver refund', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driver = Driver::factory()->create();
    $trip = Trip::factory()->create([
        'user_id' => $user->id,
        'base_price' => 100.00,
        'final_amount' => 90.00,
        'status' => TripStatus::Completed,
        'accepted_driver_id' => $driver->id,
    ]);

    $transaction = Transaction::factory()->create([
        'trip_id' => $trip->id,
        'user_id' => $user->id,
        'driver_id' => $driver->id,
        'type' => Type::Payment,
        'status' => Status::Completed,
        'amount' => 100.00,
        'final_amount' => 90.00,
        'driver_earnings' => 85.00,
        'platform_fee_amount' => 15.00,
    ]);

    // Refund 50% of what user paid (45.00)
    $refundTransaction = $this->transactionService->refundTransaction($transaction, 45.00, 'Partial refund');

    expect($refundTransaction->final_amount)->toBe(45.00)
        ->and($refundTransaction->metadata['driver_refund_amount'])->toBe(42.50) // 50% of driver earnings
        ->and($transaction->fresh()->status)->toBe(Status::Refunded)
        ->and($trip->fresh()->payment_status)->toBe(PaymentStatus::Paid); // Still paid (partial refund)
});

test('prevents refund of non-completed transaction', function () {
    $transaction = Transaction::factory()->create([
        'status' => Status::Pending,
    ]);

    expect(fn () => $this->transactionService->refundTransaction($transaction))
        ->toThrow(\App\Exceptions\Payment\RefundNotAllowedException::class);
});

test('prevents refund amount exceeding original amount', function () {
    $transaction = Transaction::factory()->create([
        'status' => Status::Completed,
        'final_amount' => 100.00,
    ]);

    expect(fn () => $this->transactionService->refundTransaction($transaction, 150.00))
        ->toThrow(\App\Exceptions\Payment\RefundNotAllowedException::class);
});

// ==================== Transaction Retry Tests ====================

test('retries failed payment by creating new transaction', function () {
    $trip = Trip::factory()->create([
        'base_price' => 100.00,
        'final_price' => 100.00,
        'status' => TripStatus::Accepted,
    ]);
    $failedTransaction = Transaction::factory()->create([
        'trip_id' => $trip->id,
        'status' => Status::Failed,
        'amount' => 100.00,
        'final_amount' => 100.00,
    ]);

    $newTransaction = $this->transactionService->retryPayment($failedTransaction);

    expect($newTransaction->id)->not->toBe($failedTransaction->id)
        ->and($newTransaction->trip_id)->toBe($trip->id)
        ->and($newTransaction->status)->toBe(Status::Pending)
        ->and($newTransaction->amount)->toBe(100.00);
});

test('prevents retry of non-failed transaction', function () {
    $transaction = Transaction::factory()->create([
        'status' => Status::Completed,
    ]);

    expect(fn () => $this->transactionService->retryPayment($transaction))
        ->toThrow(\InvalidArgumentException::class);
});
