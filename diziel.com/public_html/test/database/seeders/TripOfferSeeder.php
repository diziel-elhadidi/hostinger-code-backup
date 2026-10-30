<?php

namespace Database\Seeders;

use App\Enums\TripOffer\Status;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\Vehicle;
use Illuminate\Database\Seeder;

class TripOfferSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $trips = Trip::where('status', \App\Enums\Trip\Status::Pending)->get();
        $drivers = Driver::where('status', \App\Enums\Driver\Status::Verified)->get();

        if ($trips->isEmpty()) {
            $this->command->warn('No pending trips found. Please run TripSeeder first.');

            return;
        }

        if ($drivers->isEmpty()) {
            $this->command->warn('No verified drivers found. Please run DriverSeeder first.');

            return;
        }

        foreach ($trips as $trip) {
            // Get drivers with vehicles matching the trip's vehicle type
            $matchingDrivers = $drivers->filter(function ($driver) use ($trip) {
                return $driver->vehicles()
                    ->where('vehicle_type_id', $trip->vehicle_type_id)
                    ->where('status', \App\Enums\Vehicle\Status::Active->value)
                    ->where('verification_status', \App\Enums\Vehicle\VerificationStatus::Verified->value)
                    ->exists();
            });

            if ($matchingDrivers->isEmpty()) {
                continue;
            }

            // Create 1-3 offers per trip
            $numberOfOffers = fake()->numberBetween(1, min(3, $matchingDrivers->count()));
            $selectedDrivers = $matchingDrivers->random($numberOfOffers);

            foreach ($selectedDrivers as $driver) {
                $vehicle = $driver->vehicles()
                    ->where('vehicle_type_id', $trip->vehicle_type_id)
                    ->where('status', \App\Enums\Vehicle\Status::Active->value)
                    ->where('verification_status', \App\Enums\Vehicle\VerificationStatus::Verified->value)
                    ->first();

                if (! $vehicle) {
                    continue;
                }

                // Determine offer status
                $status = fake()->randomElement([
                    Status::Pending,
                    Status::Pending,
                    Status::Pending, // Higher chance of pending
                    Status::Accepted,
                    Status::Rejected,
                    Status::Withdrawn,
                ]);

                $offeredPrice = $trip->base_price + fake()->randomFloat(2, -20, 50);

                $offer = TripOffer::factory()
                    ->create([
                        'trip_id' => $trip->id,
                        'driver_id' => $driver->id,
                        'vehicle_id' => $vehicle->id,
                        'offered_price' => $offeredPrice,
                        'status' => $status,
                        'notes' => fake()->optional(0.3)->sentence(),
                    ]);

                // If offer is accepted, update the trip
                if ($status === Status::Accepted && $trip->status === \App\Enums\Trip\Status::Pending) {
                    $trip->update([
                        'status' => \App\Enums\Trip\Status::Accepted,
                        'accepted_driver_id' => $driver->id,
                        'accepted_vehicle_id' => $vehicle->id,
                        'accepted_at' => now(),
                    ]);
                }
            }
        }

        $this->command->info('Trip offers seeded successfully.');
    }
}
