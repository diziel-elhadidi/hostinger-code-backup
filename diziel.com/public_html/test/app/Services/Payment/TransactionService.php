<?php

namespace App\Services\Payment;

use App\Enums\Payment\Method as PaymentMethod;
use App\Enums\Transaction\Status;
use App\Enums\Transaction\Type;
use App\Exceptions\Payment\PaymentProcessingException;
use App\Exceptions\Payment\RefundNotAllowedException;
use App\Exceptions\Payment\TransactionNotFoundException;
use App\Models\Coupon;
use App\Models\Driver;
use App\Models\Transaction;
use App\Models\Trip;
use App\Models\User;
use App\Traits\AppliesFilters;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class TransactionService
{
    use AppliesFilters;
    use HandlesPagination;

    public function __construct(
        private readonly WalletService $walletService
    ) {}

    /**
     * Create a payment transaction for a trip.
     */
    public function createPaymentTransaction(Trip $trip, ?Coupon $coupon = null): Transaction
    {
        return DB::transaction(function () use ($trip, $coupon) {
            // Get coupon ID - use from existing transaction if set, otherwise from parameter
            $couponId = $trip->primaryTransaction?->coupon_id ?? $coupon?->id;

            // If final_price is set on trip, it already includes discount
            // Otherwise, use base_price (no discount)
            if ($trip->final_price !== null && $trip->final_price > 0) {
                $finalAmount = $trip->final_price;
                // Get discount from existing transaction or calculate from price difference
                $discountAmount = $trip->primaryTransaction?->discount_amount ?? max(0, $trip->base_price - $trip->final_price);
            } else {
                // No discount applied
                $finalAmount = $trip->base_price;
                $discountAmount = 0;
            }

            // Calculate platform fee based on base_price (before discount)
            $platformFeePercentage = app(\App\Services\Settings\SettingsService::class)->getPlatformFeePercentage();
            $platformFeeAmount = ($trip->base_price * $platformFeePercentage) / 100;

            // Calculate driver earnings based on base_price (before discount)
            $driverEarnings = $trip->base_price - $platformFeeAmount;

            $transaction = Transaction::create([
                'transaction_number' => Transaction::generateTransactionNumber(),
                'trip_id' => $trip->id,
                'user_id' => $trip->user_id,
                'driver_id' => $trip->accepted_driver_id,
                'type' => Type::Payment,
                'status' => Status::Pending,
                'amount' => $trip->base_price,
                'currency' => config('payment.currency', 'USD'),
                'platform_fee' => $platformFeePercentage,
                'platform_fee_amount' => $platformFeeAmount,
                'driver_earnings' => $driverEarnings,
                'coupon_id' => $couponId,
                'discount_amount' => $discountAmount,
                'final_amount' => $finalAmount,
                'description' => "Payment for trip: {$trip->trip_title}",
            ]);

            // Update trip payment status
            $trip->update([
                'payment_status' => \App\Enums\Payment\Status::Pending,
            ]);

            return $transaction;
        });
    }

    /**
     * Process payment (initiate with payment gateway).
     *
     * This method should be called after creating a transaction to initiate
     * the payment with the third-party gateway.
     *
     * Note: This method does not use a database transaction wrapper because:
     * - Each update() call is already atomic
     * - An external gateway API call occurs between the two updates
     * - Holding a transaction open during the gateway call would cause lock contention
     * - The updates are independent operations (status change vs. gateway response storage)
     */
    public function processPayment(Transaction $transaction, array $paymentData): array
    {
        // Update transaction status to processing
        $gatewayName = $paymentData['payment_gateway'] ?? config('payment.default_gateway', 'qicard');

        $transaction->update([
            'status' => Status::Processing,
            'payment_method' => $paymentData['payment_method'] ?? PaymentMethod::CreditCard,
            'payment_gateway' => $gatewayName,
        ]);

        // Initialize gateway service
        $gatewayService = $this->getGatewayService($gatewayName);

        // Create payment with gateway (external API call - not wrapped in transaction)
        $gatewayResponse = $gatewayService->createPayment($transaction, [
            'finish_url' => $paymentData['finish_url'] ?? null,
            'notification_url' => $paymentData['notification_url'] ?? null,
            'locale' => $paymentData['locale'] ?? app()->getLocale(),
            'browser_info' => $paymentData['browser_info'] ?? null,
        ]);

        // Update transaction with gateway response (atomic operation)
        $transaction->update([
            'payment_gateway_transaction_id' => $gatewayResponse['gateway_transaction_id'] ?? $gatewayResponse['payment_id'] ?? null,
            'payment_gateway_response' => $gatewayResponse['raw_response'] ?? $gatewayResponse,
        ]);

        return [
            'transaction_id' => $transaction->id,
            'transaction_number' => $transaction->transaction_number,
            'amount' => $transaction->final_amount,
            'currency' => $transaction->currency,
            'description' => $transaction->description,
            'form_url' => $gatewayResponse['form_url'] ?? null,
            'payment_id' => $gatewayResponse['payment_id'] ?? null,
            'gateway_response' => $gatewayResponse,
        ];
    }

    /**
     * Get gateway service instance.
     */
    private function getGatewayService(string $gatewayName): object
    {
        return match ($gatewayName) {
            'qicard' => app(\App\Services\Payment\Gateways\QiCardGatewayService::class),
            default => throw new PaymentProcessingException(trans('messages.unsupported_payment_gateway', ['gateway' => $gatewayName])),
        };
    }

    /**
     * Complete a cash payment transaction.
     *
     * When customer pays driver cash, deduct platform fee from driver's wallet
     * instead of crediting driver earnings.
     */
    public function completeCashPayment(Transaction $transaction): void
    {
        // Check if payment method is cash
        if ($transaction->payment_method !== PaymentMethod::Cash) {
            throw new \InvalidArgumentException('Transaction is not a cash payment');
        }

        // Prevent duplicate processing
        if ($transaction->status === Status::Completed) {
            Log::info('Cash payment transaction already completed', ['transaction_id' => $transaction->id]);

            return;
        }

        DB::transaction(function () use ($transaction) {
            // Lock transaction row to prevent race conditions
            $transaction = Transaction::where('id', $transaction->id)
                ->lockForUpdate()
                ->first();

            if (! $transaction) {
                return;
            }

            // Double-check status to prevent race conditions
            if ($transaction->status === Status::Completed) {
                return;
            }

            // Double-check payment method
            if ($transaction->payment_method !== PaymentMethod::Cash) {
                throw new \InvalidArgumentException('Transaction is not a cash payment');
            }

            // Update transaction
            $transaction->update([
                'status' => Status::Completed,
                'processed_at' => now(),
            ]);

            // Update trip payment status
            if ($transaction->trip) {
                $transaction->trip->update([
                    'payment_status' => \App\Enums\Payment\Status::Paid,
                ]);
            }

            // IMPORTANT: Deduct platform fee from driver's wallet (allows negative balance for cash payments)
            if ($transaction->driver_id && $transaction->platform_fee_amount > 0) {
                try {
                    $this->walletService->debitWalletForCashPayment(
                        $transaction->driver,
                        $transaction->platform_fee_amount,
                        "Platform commission for cash payment - Trip #{$transaction->trip_id}",
                        'Transaction',
                        $transaction->id
                    );
                } catch (\Exception $e) {
                    Log::error('Failed to deduct platform fee from driver wallet for cash payment', [
                        'transaction_id' => $transaction->id,
                        'driver_id' => $transaction->driver_id,
                        'platform_fee_amount' => $transaction->platform_fee_amount,
                        'error' => $e->getMessage(),
                    ]);
                    throw $e; // Re-throw because this is critical for cash payments
                }
            }

            // Record coupon usage if coupon was used
            if ($transaction->coupon_id && $transaction->trip) {
                try {
                    app(CouponService::class)->recordUsage(
                        $transaction->user,
                        $transaction->coupon,
                        $transaction->trip,
                        $transaction->discount_amount
                    );
                } catch (\Exception $e) {
                    Log::error('Failed to record coupon usage for cash payment', [
                        'transaction_id' => $transaction->id,
                        'coupon_id' => $transaction->coupon_id,
                        'error' => $e->getMessage(),
                    ]);
                    // Don't throw - coupon usage is not critical for cash payment
                }
            }
        });
    }

    /**
     * Complete a transaction (called after payment gateway confirms payment).
     */
    public function completeTransaction(Transaction $transaction, array $gatewayResponse = []): void
    {
        // Prevent duplicate processing
        if ($transaction->status === Status::Completed) {
            Log::info('Transaction already completed', ['transaction_id' => $transaction->id]);

            return;
        }

        DB::transaction(function () use ($transaction, $gatewayResponse) {
            // Lock transaction row to prevent race conditions
            $transaction = \App\Models\Transaction::where('id', $transaction->id)
                ->lockForUpdate()
                ->first();

            if (! $transaction) {
                return;
            }

            // Double-check status to prevent race conditions
            if ($transaction->status === Status::Completed) {
                return;
            }

            // Extract payment ID from gateway response
            $gatewayTransactionId = $gatewayResponse['paymentId'] ?? $gatewayResponse['payment_id'] ?? $gatewayResponse['gateway_transaction_id'] ?? $transaction->payment_gateway_transaction_id;

            // Update transaction
            $transaction->update([
                'status' => Status::Completed,
                'payment_gateway_transaction_id' => $gatewayTransactionId,
                'payment_gateway_response' => array_merge(
                    $transaction->payment_gateway_response ?? [],
                    $gatewayResponse
                ),
                'processed_at' => now(),
            ]);

            // Update trip payment status
            if ($transaction->trip) {
                $transaction->trip->update([
                    'payment_status' => \App\Enums\Payment\Status::Paid,
                ]);
            }

            // Credit driver wallet if driver exists and not already credited
            if ($transaction->driver_id && $transaction->driver_earnings > 0) {
                try {
                    $this->walletService->creditWallet(
                        $transaction->driver,
                        $transaction,
                        $transaction->driver_earnings
                    );
                } catch (\Exception $e) {
                    Log::error('Failed to credit driver wallet', [
                        'transaction_id' => $transaction->id,
                        'driver_id' => $transaction->driver_id,
                        'error' => $e->getMessage(),
                    ]);
                    // Don't throw - log the error but complete the transaction
                }
            }

            // Record coupon usage if coupon was used
            if ($transaction->coupon_id && $transaction->trip) {
                try {
                    app(CouponService::class)->recordUsage(
                        $transaction->user,
                        $transaction->coupon,
                        $transaction->trip,
                        $transaction->discount_amount
                    );
                } catch (\Exception $e) {
                    Log::error('Failed to record coupon usage', [
                        'transaction_id' => $transaction->id,
                        'coupon_id' => $transaction->coupon_id,
                        'error' => $e->getMessage(),
                    ]);
                    // Don't throw - log the error but complete the transaction
                }
            }
        });
    }

    /**
     * Fail a transaction.
     */
    public function failTransaction(Transaction $transaction, string $reason): void
    {
        // Prevent processing if already completed or failed
        if (in_array($transaction->status, [Status::Completed, Status::Failed, Status::Refunded], true)) {
            Log::info('Transaction already in final state', [
                'transaction_id' => $transaction->id,
                'current_status' => $transaction->status->value,
            ]);

            return;
        }

        DB::transaction(function () use ($transaction, $reason) {
            // Lock transaction row to prevent race conditions
            $transaction = \App\Models\Transaction::where('id', $transaction->id)
                ->lockForUpdate()
                ->first();

            if (! $transaction) {
                return;
            }

            // Double-check status
            if (in_array($transaction->status, [Status::Completed, Status::Failed, Status::Refunded], true)) {
                return;
            }

            $transaction->update([
                'status' => Status::Failed,
                'failed_at' => now(),
                'failure_reason' => $reason,
            ]);

            // Update trip payment status
            if ($transaction->trip) {
                $transaction->trip->update([
                    'payment_status' => \App\Enums\Payment\Status::Unpaid,
                ]);
            }
        });
    }

    /**
     * Refund a transaction.
     *
     * @throws RefundNotAllowedException
     */
    public function refundTransaction(Transaction $transaction, ?float $amount = null, ?string $reason = null): Transaction
    {
        if ($transaction->status !== Status::Completed) {
            throw new RefundNotAllowedException(trans('messages.only_completed_transactions_refundable'));
        }

        $refundAmount = $amount ?? $transaction->final_amount;

        if ($refundAmount > $transaction->final_amount) {
            throw new RefundNotAllowedException(trans('messages.refund_amount_exceeds_original'));
        }

        return DB::transaction(function () use ($transaction, $refundAmount, $reason) {
            // Lock transaction row to prevent race conditions during refund
            $transaction = \App\Models\Transaction::where('id', $transaction->id)
                ->lockForUpdate()
                ->first();

            if (! $transaction || $transaction->status !== Status::Completed) {
                throw new RefundNotAllowedException(trans('messages.only_completed_transactions_refundable'));
            }

            // Process refund with payment gateway if gateway transaction ID exists
            if ($transaction->payment_gateway_transaction_id && $transaction->payment_gateway) {
                try {
                    $gatewayService = $this->getGatewayService($transaction->payment_gateway);
                    $gatewayResponse = $gatewayService->refundPayment(
                        $transaction->payment_gateway_transaction_id,
                        $refundAmount,
                        $reason
                    );

                    // Update transaction with refund response
                    $transaction->update([
                        'payment_gateway_response' => array_merge(
                            $transaction->payment_gateway_response ?? [],
                            ['refund_response' => $gatewayResponse]
                        ),
                    ]);
                } catch (\Exception $e) {
                    \Illuminate\Support\Facades\Log::error('Gateway refund failed', [
                        'transaction_id' => $transaction->id,
                        'error' => $e->getMessage(),
                    ]);
                    // Continue with refund even if gateway refund fails
                }
            }
            // Calculate proportional refund for driver earnings
            $driverRefundAmount = 0;
            if ($transaction->driver_earnings > 0 && $transaction->final_amount > 0) {
                $refundPercentage = $refundAmount / $transaction->final_amount;
                $driverRefundAmount = $transaction->driver_earnings * $refundPercentage;

                // Debit driver wallet if already credited
                if ($transaction->driver_id) {
                    try {
                        $this->walletService->debitWallet(
                            $transaction->driver,
                            $driverRefundAmount,
                            "Refund for transaction #{$transaction->transaction_number}",
                            'Transaction',
                            $transaction->id
                        );
                    } catch (\Exception $e) {
                        Log::warning("Failed to debit driver wallet for refund: {$e->getMessage()}");
                        // Continue with refund even if wallet debit fails
                    }
                }
            }

            // Create refund transaction
            $refundTransaction = Transaction::create([
                'transaction_number' => Transaction::generateTransactionNumber(),
                'trip_id' => $transaction->trip_id,
                'user_id' => $transaction->user_id,
                'driver_id' => $transaction->driver_id,
                'type' => Type::Refund,
                'status' => Status::Completed, // Refund is immediately processed
                'amount' => $refundAmount,
                'currency' => $transaction->currency,
                'final_amount' => $refundAmount,
                'description' => $reason ?? "Refund for transaction #{$transaction->transaction_number}",
                'metadata' => [
                    'original_transaction_id' => $transaction->id,
                    'original_transaction_number' => $transaction->transaction_number,
                    'driver_refund_amount' => $driverRefundAmount,
                    'refund_reason' => $reason,
                ],
                'processed_at' => now(),
            ]);

            // Update original transaction
            $transaction->update([
                'status' => Status::Refunded,
            ]);

            // Log refund for audit trail
            Log::info('Transaction refunded', [
                'transaction_id' => $transaction->id,
                'refund_transaction_id' => $refundTransaction->id,
                'refund_amount' => $refundAmount,
                'driver_refund_amount' => $driverRefundAmount,
                'trip_id' => $transaction->trip_id,
                'reason' => $reason,
            ]);

            // Update trip payment status only if full refund
            if ($transaction->trip) {
                if ($refundAmount >= $transaction->final_amount) {
                    $transaction->trip->update([
                        'payment_status' => \App\Enums\Payment\Status::Refunded,
                    ]);
                }
                // Partial refunds keep payment_status as Paid
            }

            return $refundTransaction;
        });
    }

    /**
     * Get a transaction by ID.
     *
     * @throws TransactionNotFoundException
     */
    public function getById(int $id): Transaction
    {
        $transaction = Transaction::with(['user', 'driver.user', 'trip', 'coupon'])
            ->find($id);

        if (! $transaction) {
            throw new TransactionNotFoundException;
        }

        return $transaction;
    }

    /**
     * Get transactions for a user.
     */
    public function getUserTransactions(User $user, array $filters = [], ?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = Transaction::where('user_id', $user->id)
            ->with(['trip', 'coupon', 'driver.user']);

        $this->applyTransactionFilters($query, $filters);

        return $query->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Get transactions for a driver.
     */
    public function getDriverTransactions(Driver $driver, array $filters = [], ?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = Transaction::where('driver_id', $driver->id)
            ->with(['trip', 'user']);

        $this->applyTransactionFilters($query, $filters);

        return $query->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Apply filters to transaction query.
     */
    private function applyTransactionFilters($query, array $filters): void
    {
        if (isset($filters['type'])) {
            $query->where('type', $filters['type']);
        }

        if (isset($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (isset($filters['date_from'])) {
            $query->whereDate('created_at', '>=', $filters['date_from']);
        }

        if (isset($filters['date_to'])) {
            $query->whereDate('created_at', '<=', $filters['date_to']);
        }

        if (isset($filters['trip_id'])) {
            $query->where('trip_id', $filters['trip_id']);
        }
    }

    /**
     * Retry a failed payment.
     */
    public function retryPayment(Transaction $transaction): Transaction
    {
        if ($transaction->status !== Status::Failed) {
            throw new \InvalidArgumentException('Only failed transactions can be retried.');
        }

        // Create a new transaction for retry
        return $this->createPaymentTransaction($transaction->trip, $transaction->coupon);
    }

    /**
     * Poll payment status from gateway (backup method if webhook fails).
     */
    public function pollPaymentStatus(Transaction $transaction): void
    {
        // Only poll if transaction is still processing
        if (! in_array($transaction->status, [Status::Pending, Status::Processing], true)) {
            return;
        }

        if (! $transaction->payment_gateway) {
            return;
        }

        try {
            $gatewayService = $this->getGatewayService($transaction->payment_gateway);

            // Try to get status by payment ID first, then by request ID
            $gatewayStatus = null;
            if ($transaction->payment_gateway_transaction_id) {
                try {
                    $gatewayStatus = $gatewayService->getPaymentStatus($transaction->payment_gateway_transaction_id);
                } catch (\Exception $e) {
                    Log::warning('Failed to get status by payment ID, trying request ID', [
                        'transaction_id' => $transaction->id,
                        'error' => $e->getMessage(),
                    ]);
                }
            }

            if (! $gatewayStatus && $transaction->transaction_number) {
                try {
                    $gatewayStatus = $gatewayService->getPaymentStatusByRequest($transaction->transaction_number);
                } catch (\Exception $e) {
                    Log::warning('Failed to get status by request ID', [
                        'transaction_id' => $transaction->id,
                        'error' => $e->getMessage(),
                    ]);
                }
            }

            if (! $gatewayStatus) {
                return;
            }

            // Map status and update transaction
            $mappedStatus = $gatewayService->mapStatus($gatewayStatus['status'] ?? '');

            if ($mappedStatus === 'completed') {
                $this->completeTransaction($transaction, $gatewayStatus);
            } elseif ($mappedStatus === 'failed') {
                $this->failTransaction(
                    $transaction,
                    $gatewayStatus['message'] ?? $gatewayStatus['error'] ?? 'Payment failed'
                );
            }
        } catch (\Exception $e) {
            Log::error('Error polling payment status', [
                'transaction_id' => $transaction->id,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
