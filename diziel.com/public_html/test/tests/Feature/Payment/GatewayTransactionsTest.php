<?php

use App\Enums\Transaction\Status;
use App\Enums\Transaction\Type;
use App\Models\Transaction;
use App\Models\User;

uses(\Illuminate\Foundation\Testing\RefreshDatabase::class);

beforeEach(function () {
    $this->user = User::factory()->create();
    $this->actingAs($this->user);
});

test('returns gateway transactions with payment_id and reference_number', function () {
    // Create a completed transaction with payment_id
    $transaction = Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-QICARD-123456789',
        'transaction_number' => 'TXN-20250127-ABC12345',
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'amount' => 10000,
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
        'processed_at' => now(),
    ]);

    $response = $this->getJson('/api/v1/payments/gateway-transactions');

    $response->assertSuccessful()
        ->assertJsonStructure([
            'success',
            'data' => [
                'integration_completed_at',
                'integration_status',
                'gateway',
                'transactions' => [
                    '*' => [
                        'transaction_id',
                        'reference_number',
                        'payment_id',
                        'type',
                        'status',
                        'amount',
                        'currency',
                        'created_at',
                        'processed_at',
                    ],
                ],
                'summary',
            ],
        ])
        ->assertJsonPath('data.transactions.0.payment_id', 'PAY-QICARD-123456789')
        ->assertJsonPath('data.transactions.0.reference_number', 'TXN-20250127-ABC12345');
});

test('filters transactions by type success', function () {
    // Create successful payment
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-SUCCESS-123',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
        'processed_at' => now(),
    ]);

    // Create refund (should not appear)
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-REFUND-456',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Refund->value,
        'status' => Status::Completed->value,
        'amount' => 5000,
        'final_amount' => 5000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 750,
        'driver_earnings' => 4250,
        'payment_method' => 'credit_card',
        'processed_at' => now(),
    ]);

    $response = $this->getJson('/api/v1/payments/gateway-transactions?type=success');

    $response->assertSuccessful();
    $transactions = $response->json('data.transactions');

    expect($transactions)->toHaveCount(1)
        ->and($transactions[0]['payment_id'])->toBe('PAY-SUCCESS-123');
});

test('filters transactions by type refund', function () {
    // Create refund
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-REFUND-789',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Refund->value,
        'status' => Status::Completed->value,
        'amount' => 5000,
        'final_amount' => 5000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 750,
        'driver_earnings' => 4250,
        'payment_method' => 'credit_card',
        'processed_at' => now(),
    ]);

    // Create successful payment (should not appear)
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-SUCCESS-999',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
        'processed_at' => now(),
    ]);

    $response = $this->getJson('/api/v1/payments/gateway-transactions?type=refund');

    $response->assertSuccessful();
    $transactions = $response->json('data.transactions');

    expect($transactions)->toHaveCount(1)
        ->and($transactions[0]['payment_id'])->toBe('PAY-REFUND-789');
});

test('filters transactions by type cancel', function () {
    // Create failed transaction
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-CANCEL-111',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Failed->value,
        'amount' => 8000,
        'final_amount' => 8000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1200,
        'driver_earnings' => 6800,
        'payment_method' => 'credit_card',
    ]);

    // Create cancelled transaction
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-CANCEL-222',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Cancelled->value,
        'amount' => 7000,
        'final_amount' => 7000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1050,
        'driver_earnings' => 5950,
        'payment_method' => 'credit_card',
    ]);

    // Create successful payment (should not appear)
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-SUCCESS-333',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
        'processed_at' => now(),
    ]);

    $response = $this->getJson('/api/v1/payments/gateway-transactions?type=cancel');

    $response->assertSuccessful();
    $transactions = $response->json('data.transactions');

    expect($transactions)->toHaveCount(2);
});

test('filters transactions by date range', function () {
    // Create transaction in date range
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-DATE-123',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
        'created_at' => '2025-01-15 10:00:00',
        'processed_at' => '2025-01-15 10:00:00',
    ]);

    // Create transaction outside date range
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-DATE-456',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
        'created_at' => '2025-02-15 10:00:00',
        'processed_at' => '2025-02-15 10:00:00',
    ]);

    $response = $this->getJson('/api/v1/payments/gateway-transactions?date_from=2025-01-01&date_to=2025-01-31');

    $response->assertSuccessful();
    $transactions = $response->json('data.transactions');

    expect($transactions)->toHaveCount(1)
        ->and($transactions[0]['payment_id'])->toBe('PAY-DATE-123');
});

test('only returns transactions with payment_gateway_transaction_id', function () {
    // Transaction with payment_id (should appear)
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-WITH-ID-123',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
    ]);

    // Transaction without payment_id (should not appear)
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => null,
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Pending->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
    ]);

    $response = $this->getJson('/api/v1/payments/gateway-transactions');

    $response->assertSuccessful();
    $transactions = $response->json('data.transactions');

    expect($transactions)->toHaveCount(1)
        ->and($transactions[0]['payment_id'])->toBe('PAY-WITH-ID-123');
});

test('only returns qicard gateway transactions', function () {
    // QiCard transaction (should appear)
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-QICARD-123',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
    ]);

    // Other gateway transaction (should not appear)
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'stripe',
        'payment_gateway_transaction_id' => 'PAY-STRIPE-456',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
    ]);

    $response = $this->getJson('/api/v1/payments/gateway-transactions');

    $response->assertSuccessful();
    $transactions = $response->json('data.transactions');

    expect($transactions)->toHaveCount(1)
        ->and($transactions[0]['payment_id'])->toBe('PAY-QICARD-123');
});

test('returns integration_completed_at from first completed transaction', function () {
    $firstTransaction = Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-FIRST-123',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
        'processed_at' => '2025-01-15 10:00:00',
    ]);

    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-SECOND-456',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
        'processed_at' => '2025-01-20 10:00:00',
    ]);

    $response = $this->getJson('/api/v1/payments/gateway-transactions');

    $response->assertSuccessful();
    $integrationDate = $response->json('data.integration_completed_at');

    expect($integrationDate)->toContain('2025-01-15');
});

test('returns summary with correct counts', function () {
    // Create successful payment
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-SUCCESS-1',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Completed->value,
        'amount' => 10000,
        'final_amount' => 10000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1500,
        'driver_earnings' => 8500,
        'payment_method' => 'credit_card',
        'processed_at' => now(),
    ]);

    // Create refund
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-REFUND-1',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Refund->value,
        'status' => Status::Completed->value,
        'amount' => 5000,
        'final_amount' => 5000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 750,
        'driver_earnings' => 4250,
        'payment_method' => 'credit_card',
        'processed_at' => now(),
    ]);

    // Create failed transaction
    Transaction::create([
        'user_id' => $this->user->id,
        'payment_gateway' => 'qicard',
        'payment_gateway_transaction_id' => 'PAY-CANCEL-1',
        'transaction_number' => Transaction::generateTransactionNumber(),
        'type' => Type::Payment->value,
        'status' => Status::Failed->value,
        'amount' => 8000,
        'final_amount' => 8000,
        'currency' => 'IQD',
        'platform_fee' => 15,
        'platform_fee_amount' => 1200,
        'driver_earnings' => 6800,
        'payment_method' => 'credit_card',
    ]);

    $response = $this->getJson('/api/v1/payments/gateway-transactions');

    $response->assertSuccessful();
    $summary = $response->json('data.summary');

    expect($summary['total'])->toBe(3)
        ->and($summary['success'])->toBe(1)
        ->and($summary['refund'])->toBe(1)
        ->and($summary['cancel'])->toBe(1);
});

test('requires authentication', function () {
    // Don't authenticate
    $response = $this->getJson('/api/v1/payments/gateway-transactions');

    $response->assertUnauthorized();
});

test('respects limit parameter', function () {
    // Create 5 transactions
    for ($i = 1; $i <= 5; $i++) {
        Transaction::create([
            'user_id' => $this->user->id,
            'payment_gateway' => 'qicard',
            'payment_gateway_transaction_id' => "PAY-LIMIT-{$i}",
            'transaction_number' => Transaction::generateTransactionNumber(),
            'type' => Type::Payment->value,
            'status' => Status::Completed->value,
            'amount' => 10000,
            'final_amount' => 10000,
            'currency' => 'IQD',
            'platform_fee' => 15,
            'platform_fee_amount' => 1500,
            'driver_earnings' => 8500,
            'payment_method' => 'credit_card',
            'processed_at' => now(),
        ]);
    }

    $response = $this->getJson('/api/v1/payments/gateway-transactions?limit=3');

    $response->assertSuccessful();
    $transactions = $response->json('data.transactions');

    expect($transactions)->toHaveCount(3);
});

