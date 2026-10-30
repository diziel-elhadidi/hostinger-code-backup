<?php

namespace Database\Seeders;

use App\Enums\Payment\Method as PaymentMethod;
use App\Enums\Transaction\Status;
use App\Enums\Transaction\Type;
use App\Models\Transaction;
use App\Models\Trip;
use Illuminate\Database\Seeder;

class TransactionSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Create transactions for existing trips
        $trips = Trip::whereNotNull('accepted_driver_id')
            ->whereIn('status', ['accepted', 'started', 'completed'])
            ->get();

        foreach ($trips as $trip) {
            // Create a payment transaction for completed/accepted trips
            if ($trip->status !== 'cancelled') {
                Transaction::factory()->create([
                    'trip_id' => $trip->id,
                    'user_id' => $trip->user_id,
                    'driver_id' => $trip->accepted_driver_id,
                    'type' => Type::Payment,
                    'status' => $trip->status === 'completed' ? Status::Completed : Status::Pending,
                    'amount' => $trip->base_price,
                    'final_amount' => $trip->final_price ?? $trip->base_price,
                    'payment_method' => PaymentMethod::CreditCard,
                ]);
            }
        }

        // Create some additional random transactions
        Transaction::factory(10)->payment()->create();
    }
}
