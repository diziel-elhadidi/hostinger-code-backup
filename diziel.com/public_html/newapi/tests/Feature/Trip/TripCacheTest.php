<?php

use App\Enums\UserType;
use App\Enums\VehicleType;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\User;
use App\Models\Vehicle;
use Illuminate\Support\Facades\Cache;

uses(\Illuminate\Foundation\Testing\RefreshDatabase::class);

beforeEach(function () {
    Cache::flush();
});

test('driver vehicle types are cached when fetching trips', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    Vehicle::factory()->create(['driver_id' => $driver->id, 'vehicle_type' => VehicleType::Sedan->value]);
    Vehicle::factory()->create(['driver_id' => $driver->id, 'vehicle_type' => VehicleType::Suv->value]);

    $cacheKey = "driver:{$driver->id}:vehicle_types";

    // First request should cache the vehicle types
    $this->actingAs($driverUser)
        ->getJson('/api/v1/trips');

    expect(Cache::has($cacheKey))->toBeTrue();
    $cachedTypes = Cache::get($cacheKey);
    expect($cachedTypes)->toContain(VehicleType::Sedan->value);
    expect($cachedTypes)->toContain(VehicleType::Suv->value);
});

test('driver vehicle types cache is invalidated when vehicle is created', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    Vehicle::factory()->create(['driver_id' => $driver->id, 'vehicle_type' => VehicleType::Sedan->value]);

    $cacheKey = "driver:{$driver->id}:vehicle_types";

    // Populate cache
    $this->actingAs($driverUser)
        ->getJson('/api/v1/trips');

    expect(Cache::has($cacheKey))->toBeTrue();

    // Create a new vehicle
    $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', [
            'make' => 'Toyota',
            'model' => 'Camry',
            'year' => 2023,
            'vehicle_type' => VehicleType::Truck->value,
            'color' => 'Blue',
            'license_plate' => 'ABC123',
        ]);

    // Cache should be cleared
    expect(Cache::has($cacheKey))->toBeFalse();
});

test('driver vehicle types cache is invalidated when vehicle is updated', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create([
        'driver_id' => $driver->id,
        'vehicle_type' => VehicleType::Sedan->value,
    ]);

    $cacheKey = "driver:{$driver->id}:vehicle_types";

    // Populate cache
    $this->actingAs($driverUser)
        ->getJson('/api/v1/trips');

    expect(Cache::has($cacheKey))->toBeTrue();

    // Update vehicle type
    $this->actingAs($driverUser)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", [
            'vehicle_type' => VehicleType::Suv->value,
        ]);

    // Cache should be cleared
    expect(Cache::has($cacheKey))->toBeFalse();
});

test('trip cache is invalidated when trip is updated', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create(['user_id' => $user->id, 'status' => \App\Enums\Trip\Status::Pending]);

    $cacheKey = "trip:{$trip->id}:full";

    // Populate cache by fetching trip
    $this->actingAs($user)
        ->getJson("/api/v1/trips/{$trip->id}");

    expect(Cache::has($cacheKey))->toBeTrue();

    // Update trip
    $this->actingAs($user)
        ->putJson("/api/v1/trips/{$trip->id}", [
            'pickup_address' => 'Updated Address',
        ]);

    // Cache should be cleared
    expect(Cache::has($cacheKey))->toBeFalse();
});

test('trip cache is invalidated when trip status changes', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);
    $offer = \App\Models\TripOffer::factory()->create([
        'trip_id' => $trip->id,
        'driver_id' => $driver->id,
        'vehicle_id' => $vehicle->id,
        'status' => \App\Enums\TripOffer\Status::Pending,
    ]);

    $cacheKey = "trip:{$trip->id}:full";

    // Populate cache
    $this->actingAs($user)
        ->getJson("/api/v1/trips/{$trip->id}");

    expect(Cache::has($cacheKey))->toBeTrue();

    // Accept offer (changes trip status)
    $this->actingAs($user)
        ->postJson("/api/v1/trips/{$trip->id}/accept-offer", [
            'offer_id' => $offer->id,
        ]);

    // Cache should be cleared
    expect(Cache::has($cacheKey))->toBeFalse();
});

