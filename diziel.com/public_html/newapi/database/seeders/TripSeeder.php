<?php

namespace Database\Seeders;

use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\User;
use App\Models\Vehicle;
use Illuminate\Database\Seeder;

class TripSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Create some regular users
        $users = User::factory()->count(5)->create();

        // Create some drivers with vehicles
        $drivers = Driver::factory()->count(10)->verified()->create();
        
        foreach ($drivers as $driver) {
            Vehicle::factory()->count(rand(1, 2))->create([
                'driver_id' => $driver->id,
            ]);
        }

        // Create trips for users with varied data
        // Some trips with all fields, some with minimal fields
        $tripsWithAllFields = Trip::factory()->count(8)->withAllFields()->create([
            'user_id' => fn () => $users->random()->id,
        ]);

        $tripsMinimal = Trip::factory()->count(12)->create([
            'user_id' => fn () => $users->random()->id,
        ]);

        $trips = $tripsWithAllFields->merge($tripsMinimal);

        // Create offers for some trips
        foreach ($trips->take(10) as $trip) {
            $availableDrivers = $drivers->random(rand(1, 3));
            
            foreach ($availableDrivers as $driver) {
                $vehicle = $driver->vehicles->first();
                
                if ($vehicle) {
                    TripOffer::factory()->create([
                        'trip_id' => $trip->id,
                        'driver_id' => $driver->id,
                        'vehicle_id' => $vehicle->id,
                        'offered_price' => $trip->base_price + rand(-20, 50),
                    ]);
                }
            }
        }

        // Accept some offers
        $tripsWithOffers = $trips->take(5);
        foreach ($tripsWithOffers as $trip) {
            $offer = $trip->offers->first();
            if ($offer) {
                $trip->acceptOffer($offer);
            }
        }
    }
}

