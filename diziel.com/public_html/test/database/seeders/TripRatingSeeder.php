<?php

namespace Database\Seeders;

use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripRating;
use App\Models\User;
use App\Services\Rating\RatingService;
use Illuminate\Database\Seeder;

class TripRatingSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $ratingService = app(RatingService::class);

        // Get existing completed trips
        $completedTrips = Trip::where('status', 'completed')
            ->whereNotNull('accepted_driver_id')
            ->get();

        if ($completedTrips->isEmpty()) {
            $this->command->warn('No completed trips found. Creating some completed trips first...');
            
            // Create some completed trips for seeding
            $users = User::where('type', 'user')->get();
            $drivers = Driver::all();

            if ($users->isEmpty() || $drivers->isEmpty()) {
                $this->command->warn('Need users and drivers to create trips. Skipping rating seeder.');
                return;
            }

            $completedTrips = Trip::factory()
                ->count(20)
                ->create([
                    'status' => 'completed',
                    'user_id' => fn () => $users->random()->id,
                    'accepted_driver_id' => fn () => $drivers->random()->id,
                    'completed_at' => now()->subDays(rand(1, 30)),
                ]);
        }

        $users = User::where('type', 'user')->get();
        $drivers = Driver::all();

        if ($users->isEmpty() || $drivers->isEmpty()) {
            $this->command->warn('Need users and drivers to create ratings. Skipping rating seeder.');
            return;
        }

        // Create ratings from users to drivers
        foreach ($completedTrips->take(30) as $trip) {
            if (!$trip->accepted_driver_id || !$trip->user_id) {
                continue;
            }

            $driver = Driver::find($trip->accepted_driver_id);
            $user = User::find($trip->user_id);

            if (!$driver || !$user) {
                continue;
            }

            // Check if user already rated this trip
            $existingRating = TripRating::where('trip_id', $trip->id)
                ->where('rated_by_user_id', $user->id)
                ->exists();

            if (!$existingRating) {
                TripRating::factory()
                    ->userRatingDriver($trip, $user, $driver)
                    ->highRating()
                    ->withAllAspects()
                    ->create();
            }
        }

        // Create some medium and low ratings for variety
        foreach ($completedTrips->skip(30)->take(15) as $trip) {
            if (!$trip->accepted_driver_id || !$trip->user_id) {
                continue;
            }

            $driver = Driver::find($trip->accepted_driver_id);
            $user = User::find($trip->user_id);

            if (!$driver || !$user) {
                continue;
            }

            $existingRating = TripRating::where('trip_id', $trip->id)
                ->where('rated_by_user_id', $user->id)
                ->exists();

            if (!$existingRating) {
                TripRating::factory()
                    ->userRatingDriver($trip, $user, $driver)
                    ->mediumRating()
                    ->withAllAspects()
                    ->create();
            }
        }

        foreach ($completedTrips->skip(45)->take(5) as $trip) {
            if (!$trip->accepted_driver_id || !$trip->user_id) {
                continue;
            }

            $driver = Driver::find($trip->accepted_driver_id);
            $user = User::find($trip->user_id);

            if (!$driver || !$user) {
                continue;
            }

            $existingRating = TripRating::where('trip_id', $trip->id)
                ->where('rated_by_user_id', $user->id)
                ->exists();

            if (!$existingRating) {
                TripRating::factory()
                    ->userRatingDriver($trip, $user, $driver)
                    ->lowRating()
                    ->withAllAspects()
                    ->create();
            }
        }

        // Create ratings from drivers to users (bidirectional)
        foreach ($completedTrips->take(20) as $trip) {
            if (!$trip->accepted_driver_id || !$trip->user_id) {
                continue;
            }

            $driver = Driver::find($trip->accepted_driver_id);
            $user = User::find($trip->user_id);

            if (!$driver || !$user || !$driver->user_id) {
                continue;
            }

            // Check if driver already rated this trip
            $existingRating = TripRating::where('trip_id', $trip->id)
                ->where('rated_by_user_id', $driver->user_id)
                ->exists();

            if (!$existingRating) {
                TripRating::factory()
                    ->driverRatingUser($trip, $driver, $user)
                    ->highRating()
                    ->withAllAspects()
                    ->create();
            }
        }

        // Recalculate driver and user ratings after seeding
        $this->command->info('Recalculating driver and user ratings...');
        
        $ratedDrivers = Driver::whereHas('ratings')->get();
        foreach ($ratedDrivers as $driver) {
            $ratingService->updateDriverRating($driver);
        }

        $ratedUsers = User::whereHas('ratings')->get();
        foreach ($ratedUsers as $user) {
            $ratingService->updateUserRating($user);
        }

        $this->command->info('Trip ratings seeded successfully!');
    }
}

