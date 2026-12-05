<?php

namespace App\Services\Payment;

use App\Enums\Wallet\TransactionStatus;
use App\Enums\Wallet\TransactionType;
use App\Exceptions\Payment\InsufficientWalletBalanceException;
use App\Exceptions\Payment\WalletNotFoundException;
use App\Models\Driver;
use App\Models\DriverWallet;
use App\Models\Transaction;
use App\Models\WalletTransaction;
use App\Traits\AppliesFilters;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class WalletService
{
    use AppliesFilters;
    use HandlesPagination;

    /**
     * Get or create a wallet for a driver.
     */
    public function getOrCreateWallet(Driver $driver): DriverWallet
    {
        $wallet = DriverWallet::where('driver_id', $driver->id)->first();

        if (! $wallet) {
            $wallet = DriverWallet::create([
                'driver_id' => $driver->id,
                'balance' => 0,
                'pending_balance' => 0,
                'total_earnings' => 0,
                'total_withdrawn' => 0,
                'currency' => config('payment.currency', 'USD'),
                'is_active' => true,
            ]);
        }

        return $wallet;
    }

    /**
     * Credit the driver wallet.
     */
    public function creditWallet(Driver $driver, Transaction $transaction, float $amount): WalletTransaction
    {
        return DB::transaction(function () use ($driver, $transaction, $amount) {
            // Lock wallet for update to prevent race conditions
            $wallet = DriverWallet::firstOrCreate(
                ['driver_id' => $driver->id],
                [
                    'balance' => 0,
                    'pending_balance' => 0,
                    'total_earnings' => 0,
                    'total_withdrawn' => 0,
                    'currency' => config('payment.currency', 'USD'),
                    'is_active' => true,
                ]
            );

            // Reload with lock if wallet already existed
            if (! $wallet->wasRecentlyCreated) {
                $wallet = DriverWallet::where('driver_id', $driver->id)
                    ->lockForUpdate()
                    ->first();
            }

            $balanceBefore = $wallet->balance;
            $balanceAfter = $balanceBefore + $amount;

            // Update wallet
            $wallet->update([
                'balance' => $balanceAfter,
                'total_earnings' => $wallet->total_earnings + $amount,
                'last_transaction_at' => now(),
            ]);

            // Create wallet transaction
            $walletTransaction = WalletTransaction::create([
                'wallet_id' => $wallet->id,
                'transaction_id' => $transaction->id,
                'type' => TransactionType::Credit,
                'amount' => $amount,
                'balance_before' => $balanceBefore,
                'balance_after' => $balanceAfter,
                'description' => "Earnings from trip #{$transaction->trip_id}",
                'reference_type' => 'Trip',
                'reference_id' => $transaction->trip_id,
                'status' => TransactionStatus::Completed,
            ]);

            return $walletTransaction;
        });
    }

    /**
     * Debit the driver wallet.
     *
     * @throws InsufficientWalletBalanceException
     */
    public function debitWallet(Driver $driver, float $amount, string $description, ?string $referenceType = null, ?int $referenceId = null): WalletTransaction
    {
        return DB::transaction(function () use ($driver, $amount, $description, $referenceType, $referenceId) {
            // Lock wallet for update to prevent race conditions
            $wallet = DriverWallet::where('driver_id', $driver->id)
                ->lockForUpdate()
                ->first();

            if (! $wallet) {
                throw new WalletNotFoundException;
            }

            if (! $wallet->hasSufficientBalance($amount)) {
                throw new InsufficientWalletBalanceException(
                    trans('messages.insufficient_balance_details', [
                        'available' => $wallet->available_balance,
                        'required' => $amount,
                    ])
                );
            }

            $balanceBefore = $wallet->balance;
            $balanceAfter = $balanceBefore - $amount;

            // Update wallet
            $wallet->update([
                'balance' => $balanceAfter,
                'total_withdrawn' => $wallet->total_withdrawn + $amount,
                'last_transaction_at' => now(),
            ]);

            // Create wallet transaction
            $walletTransaction = WalletTransaction::create([
                'wallet_id' => $wallet->id,
                'type' => TransactionType::Debit,
                'amount' => $amount,
                'balance_before' => $balanceBefore,
                'balance_after' => $balanceAfter,
                'description' => $description,
                'reference_type' => $referenceType,
                'reference_id' => $referenceId,
                'status' => TransactionStatus::Completed,
            ]);

            return $walletTransaction;
        });
    }

    /**
     * Debit wallet for cash payment (allows negative balance).
     * This is used when driver receives cash payment and platform fee is deducted.
     */
    public function debitWalletForCashPayment(Driver $driver, float $amount, string $description, ?string $referenceType = null, ?int $referenceId = null): WalletTransaction
    {
        return DB::transaction(function () use ($driver, $amount, $description, $referenceType, $referenceId) {
            // Lock wallet for update to prevent race conditions
            $wallet = DriverWallet::where('driver_id', $driver->id)
                ->lockForUpdate()
                ->first();

            if (! $wallet) {
                throw new WalletNotFoundException;
            }

            // Allow negative balance for cash payments
            $balanceBefore = $wallet->balance;
            $balanceAfter = $balanceBefore - $amount;

            // Update wallet
            $wallet->update([
                'balance' => $balanceAfter,
                'total_withdrawn' => $wallet->total_withdrawn + $amount,
                'last_transaction_at' => now(),
            ]);

            // Create wallet transaction
            $walletTransaction = WalletTransaction::create([
                'wallet_id' => $wallet->id,
                'type' => TransactionType::Debit,
                'amount' => $amount,
                'balance_before' => $balanceBefore,
                'balance_after' => $balanceAfter,
                'description' => $description,
                'reference_type' => $referenceType,
                'reference_id' => $referenceId,
                'status' => TransactionStatus::Completed,
            ]);

            return $walletTransaction;
        });
    }

    /**
     * Get wallet for a driver.
     *
     * @throws WalletNotFoundException
     */
    public function getWallet(Driver $driver): DriverWallet
    {
        $wallet = DriverWallet::where('driver_id', $driver->id)->first();

        if (! $wallet) {
            throw new WalletNotFoundException;
        }

        return $wallet;
    }

    /**
     * Get wallet balance.
     */
    public function getWalletBalance(Driver $driver): array
    {
        $wallet = $this->getOrCreateWallet($driver);

        // Refresh wallet to get latest data
        $wallet->refresh();

        return [
            'balance' => $wallet->balance,
            'available_balance' => $wallet->available_balance,
            'pending_balance' => $wallet->pending_balance,
            'total_earnings' => $wallet->total_earnings,
            'total_withdrawn' => $wallet->total_withdrawn,
            'currency' => $wallet->currency,
        ];
    }

    /**
     * Get wallet transactions with pagination.
     */
    public function getWalletTransactions(Driver $driver, array $filters = [], ?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $wallet = $this->getOrCreateWallet($driver);

        $query = WalletTransaction::where('wallet_id', $wallet->id)
            ->with(['transaction']);

        // Apply filters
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

        return $query->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Request a withdrawal.
     *
     * @throws InsufficientWalletBalanceException
     */
    public function requestWithdrawal(Driver $driver, float $amount, array $bankDetails): Transaction
    {
        return DB::transaction(function () use ($driver, $amount, $bankDetails) {
            // Get wallet and lock for update to prevent race conditions
            $wallet = DriverWallet::where('driver_id', $driver->id)
                ->lockForUpdate()
                ->first();

            if (! $wallet) {
                throw new WalletNotFoundException;
            }

            // Check balance inside transaction after locking
            if (! $wallet->hasSufficientBalance($amount)) {
                throw new InsufficientWalletBalanceException(
                    trans('messages.insufficient_balance_details', [
                        'available' => $wallet->available_balance,
                        'required' => $amount,
                    ])
                );
            }
            // Create withdrawal transaction
            $transaction = Transaction::create([
                'transaction_number' => Transaction::generateTransactionNumber(),
                'user_id' => $driver->user_id,
                'driver_id' => $driver->id,
                'type' => \App\Enums\Transaction\Type::Withdrawal,
                'status' => \App\Enums\Transaction\Status::Pending,
                'amount' => $amount,
                'currency' => $wallet->currency,
                'final_amount' => $amount,
                'description' => 'Withdrawal request',
                'metadata' => $bankDetails,
            ]);

            // Move amount to pending
            $wallet->update([
                'pending_balance' => $wallet->pending_balance + $amount,
                'last_transaction_at' => now(),
            ]);

            // Create wallet transaction record
            WalletTransaction::create([
                'wallet_id' => $wallet->id,
                'transaction_id' => $transaction->id,
                'type' => TransactionType::Debit,
                'amount' => $amount,
                'balance_before' => $wallet->balance,
                'balance_after' => $wallet->balance,
                'description' => 'Withdrawal request',
                'reference_type' => 'Withdrawal',
                'reference_id' => $transaction->id,
                'status' => TransactionStatus::Pending,
            ]);

            return $transaction;
        }, 5); // 5 attempts to handle deadlocks
    }

    /**
     * Process a withdrawal (admin function).
     */
    public function processWithdrawal(Transaction $withdrawalTransaction): void
    {
        if ($withdrawalTransaction->type !== \App\Enums\Transaction\Type::Withdrawal) {
            throw new \InvalidArgumentException('Transaction is not a withdrawal.');
        }

        DB::transaction(function () use ($withdrawalTransaction) {
            // Debit the actual balance (debitWallet locks the wallet internally)
            $this->debitWallet(
                $withdrawalTransaction->driver,
                $withdrawalTransaction->amount,
                "Withdrawal processed - Transaction #{$withdrawalTransaction->transaction_number}",
                'Withdrawal',
                $withdrawalTransaction->id
            );

            // Lock wallet to update pending balance atomically
            $wallet = DriverWallet::where('driver_id', $withdrawalTransaction->driver_id)
                ->lockForUpdate()
                ->first();

            if (! $wallet) {
                throw new WalletNotFoundException;
            }

            // Remove from pending
            $wallet->update([
                'pending_balance' => max(0, $wallet->pending_balance - $withdrawalTransaction->amount),
            ]);

            // Update withdrawal transaction
            $withdrawalTransaction->update([
                'status' => \App\Enums\Transaction\Status::Completed,
                'processed_at' => now(),
            ]);

            // Update wallet transaction status
            WalletTransaction::where('transaction_id', $withdrawalTransaction->id)
                ->where('status', TransactionStatus::Pending)
                ->update(['status' => TransactionStatus::Completed]);
        });
    }

    /**
     * Cancel a withdrawal request.
     */
    public function cancelWithdrawal(Transaction $withdrawalTransaction): void
    {
        if ($withdrawalTransaction->type !== \App\Enums\Transaction\Type::Withdrawal) {
            throw new \InvalidArgumentException('Transaction is not a withdrawal.');
        }

        DB::transaction(function () use ($withdrawalTransaction) {
            // Lock wallet for update to prevent race conditions
            $wallet = DriverWallet::where('driver_id', $withdrawalTransaction->driver_id)
                ->lockForUpdate()
                ->first();

            if (! $wallet) {
                throw new WalletNotFoundException;
            }

            // Remove from pending
            $wallet->update([
                'pending_balance' => max(0, $wallet->pending_balance - $withdrawalTransaction->amount),
            ]);

            // Update withdrawal transaction
            $withdrawalTransaction->update([
                'status' => \App\Enums\Transaction\Status::Cancelled,
            ]);

            // Update wallet transaction status
            WalletTransaction::where('transaction_id', $withdrawalTransaction->id)
                ->where('status', TransactionStatus::Pending)
                ->update(['status' => TransactionStatus::Cancelled]);
        });
    }

    /**
     * Credit wallet for manual deposit (admin function).
     * Used when driver pays cash to settle debt or deposit money.
     */
    public function creditWalletForDeposit(
        Driver $driver,
        float $amount,
        string $description,
        ?string $referenceNumber = null,
        ?array $metadata = null
    ): Transaction {
        return DB::transaction(function () use ($driver, $amount, $description, $referenceNumber, $metadata) {
            // Get or create wallet
            $wallet = $this->getOrCreateWallet($driver);

            // Lock wallet for update
            $wallet = DriverWallet::where('driver_id', $driver->id)
                ->lockForUpdate()
                ->first();

            if (! $wallet) {
                throw new WalletNotFoundException;
            }

            $balanceBefore = $wallet->balance;
            $balanceAfter = $balanceBefore + $amount;

            // Prepare metadata
            $transactionMetadata = $metadata ?? [];
            if ($referenceNumber) {
                $transactionMetadata['reference_number'] = $referenceNumber;
            }

            // Create deposit transaction
            $transaction = Transaction::create([
                'transaction_number' => Transaction::generateTransactionNumber(),
                'user_id' => $driver->user_id,
                'driver_id' => $driver->id,
                'type' => \App\Enums\Transaction\Type::Deposit,
                'status' => \App\Enums\Transaction\Status::Completed,
                'amount' => $amount,
                'currency' => $wallet->currency,
                'final_amount' => $amount,
                'description' => $description,
                'metadata' => $transactionMetadata,
                'processed_at' => now(),
            ]);

            // Update wallet
            $wallet->update([
                'balance' => $balanceAfter,
                'total_earnings' => $wallet->total_earnings + $amount,
                'last_transaction_at' => now(),
            ]);

            // Refresh wallet to get latest data
            $wallet->refresh();

            // Create wallet transaction
            WalletTransaction::create([
                'wallet_id' => $wallet->id,
                'transaction_id' => $transaction->id,
                'type' => TransactionType::Credit,
                'amount' => $amount,
                'balance_before' => $balanceBefore,
                'balance_after' => $balanceAfter,
                'description' => $description,
                'reference_type' => 'Deposit',
                'reference_id' => $transaction->id,
                'status' => TransactionStatus::Completed,
            ]);

            return $transaction;
        });
    }
}
