<?php

namespace Database\Seeders;

use App\Enums\Wallet\TransactionStatus;
use App\Enums\Wallet\TransactionType;
use App\Models\DriverWallet;
use App\Models\Transaction;
use App\Models\WalletTransaction;
use Illuminate\Database\Seeder;

class WalletTransactionSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Get wallets with transactions
        $wallets = DriverWallet::has('transactions', '>=', 1)->get();

        if ($wallets->isEmpty()) {
            // Create some wallet transactions for existing wallets
            $wallets = DriverWallet::all();

            foreach ($wallets->take(10) as $wallet) {
                // Create credit transactions (earnings)
                WalletTransaction::factory()
                    ->count(3)
                    ->credit()
                    ->completed()
                    ->create([
                        'wallet_id' => $wallet->id,
                        'balance_before' => $wallet->balance,
                        'balance_after' => $wallet->balance + 100,
                    ]);

                // Create debit transactions (withdrawals)
                if ($wallet->balance > 50) {
                    WalletTransaction::factory()
                        ->count(1)
                        ->debit()
                        ->completed()
                        ->create([
                            'wallet_id' => $wallet->id,
                            'balance_before' => $wallet->balance + 100,
                            'balance_after' => $wallet->balance + 50,
                        ]);
                }
            }
        } else {
            // Create wallet transactions for transactions that don't have wallet transactions
            $existingWalletTransactionIds = \App\Models\WalletTransaction::whereNotNull('transaction_id')
                ->pluck('transaction_id')
                ->toArray();

            $transactions = Transaction::whereNotNull('driver_id')
                ->where('status', 'completed')
                ->whereNotIn('id', $existingWalletTransactionIds)
                ->get();

            foreach ($transactions->take(20) as $transaction) {
                $wallet = DriverWallet::where('driver_id', $transaction->driver_id)->first();

                if ($wallet) {
                    WalletTransaction::factory()->create([
                        'wallet_id' => $wallet->id,
                        'transaction_id' => $transaction->id,
                        'type' => TransactionType::Credit->value,
                        'amount' => $transaction->driver_earnings,
                        'balance_before' => $wallet->balance,
                        'balance_after' => $wallet->balance + $transaction->driver_earnings,
                        'status' => TransactionStatus::Completed->value,
                        'description' => 'Trip earnings',
                        'reference_type' => 'Trip',
                        'reference_id' => $transaction->trip_id,
                    ]);
                }
            }
        }

        // Create some additional random wallet transactions
        WalletTransaction::factory(15)->create();
    }
}
