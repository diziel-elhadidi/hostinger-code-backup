<?php

use App\Enums\TripOffer\Status as OfferStatus;
use App\Enums\Trip\Status as TripStatus;
use App\Enums\UserType;
use App\Enums\VehicleType;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\User;
use App\Models\Vehicle;

uses(\Illuminate\Foundation\Testing\RefreshDatabase::class);

// ==================== List Offers Tests ====================

test('trip owner can list offers for their trip', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $driver1 = Driver::factory()->create();
    $driver2 = Driver::factory()->create();
    $vehicle1 = Vehicle::factory()->create(['driver_id' => $driver1->id]);
    $vehicle2 = Vehicle::factory()->create(['driver_id' => $driver2->id]);

    TripOffer::factory()->pending()->create([
        'trip_id' => $trip->id,
        'driver_id' => $driver1->id,
        'vehicle_id' => $vehicle1->id,
    ]);
    TripOffer::factory()->pending()->create([
        'trip_id' => $trip->id,
        'driver_id' => $driver2->id,
        'vehicle_id' => $vehicle2->id,
    ]);

    $response = $this->actingAs($user)
        ->getJson("/api/v1/trips/{$trip->id}/offers");

    $response->assertSuccessful()
        ->assertJsonCount(2, 'data');
});

test('other users cannot list offers for trip', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $otherUser = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $otherUser->id]);

    $response = $this->actingAs($user)
        ->getJson("/api/v1/trips/{$trip->id}/offers");

    $response->assertForbidden();
});

// ==================== Create Offer Tests ====================

test('driver can create offer for pending trip', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->active()->verified()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->active()->verified()->create([
        'driver_id' => $driver->id,
        'vehicle_type' => VehicleType::Sedan->value,
    ]);

    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create([
        'user_id' => $user->id,
        'vehicle_type' => VehicleType::Sedan->value,
    ]);

    $response = $this->actingAs($driverUser)
        ->postJson("/api/v1/trips/{$trip->id}/offers", [
            'offered_price' => 55.00,
            'vehicle_id' => $vehicle->id,
            'notes' => 'I can do this trip',
        ]);

    $response->assertCreated()
        ->assertJsonStructure([
            'success',
            'message',
            'data' => [
                'id',
                'offered_price',
                'status',
                'driver',
                'vehicle',
            ],
        ]);

    expect(TripOffer::count())->toBe(1);
    expect(TripOffer::first()->status)->toBe(OfferStatus::Pending);
});

test('driver can approve user base price', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->active()->verified()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->active()->verified()->create(['driver_id' => $driver->id]);

    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create([
        'user_id' => $user->id,
        'base_price' => 50.00,
    ]);

    $response = $this->actingAs($driverUser)
        ->postJson("/api/v1/trips/{$trip->id}/offers", [
            'offered_price' => 50.00, // Same as base price = approval
            'vehicle_id' => $vehicle->id,
        ]);

    $response->assertCreated();
    expect(TripOffer::first()->offered_price)->toBe(50.00);
});

test('driver cannot create duplicate pending offer', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->active()->verified()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->active()->verified()->create(['driver_id' => $driver->id]);

    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    TripOffer::factory()->pending()->create([
        'trip_id' => $trip->id,
        'driver_id' => $driver->id,
        'vehicle_id' => $vehicle->id,
    ]);

    $response = $this->actingAs($driverUser)
        ->postJson("/api/v1/trips/{$trip->id}/offers", [
            'offered_price' => 55.00,
            'vehicle_id' => $vehicle->id,
        ]);

    $response->assertUnprocessable();
});

test('user cannot create offer', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $response = $this->actingAs($user)
        ->postJson("/api/v1/trips/{$trip->id}/offers", [
            'offered_price' => 55.00,
            'vehicle_id' => 1,
        ]);

    $response->assertForbidden();
});

test('offer creation requires valid vehicle', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->active()->verified()->create(['user_id' => $driverUser->id]);
    $otherDriver = Driver::factory()->create();
    $otherVehicle = Vehicle::factory()->create(['driver_id' => $otherDriver->id]);

    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $response = $this->actingAs($driverUser)
        ->postJson("/api/v1/trips/{$trip->id}/offers", [
            'offered_price' => 55.00,
            'vehicle_id' => $otherVehicle->id, // Not driver's vehicle
        ]);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['vehicle_id']);
});

// ==================== Show Offer Tests ====================

test('can view offer details', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $driver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);
    $offer = TripOffer::factory()->pending()->create([
        'trip_id' => $trip->id,
        'driver_id' => $driver->id,
        'vehicle_id' => $vehicle->id,
    ]);

    $response = $this->actingAs($user)
        ->getJson("/api/v1/trips/{$trip->id}/offers/{$offer->id}");

    $response->assertSuccessful()
        ->assertJsonPath('data.id', $offer->id);
});

// ==================== Update Offer Tests ====================

test('driver can update their pending offer', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $offer = TripOffer::factory()->pending()->create([
        'trip_id' => $trip->id,
        'driver_id' => $driver->id,
        'vehicle_id' => $vehicle->id,
        'offered_price' => 50.00,
    ]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/trips/{$trip->id}/offers/{$offer->id}", [
            'offered_price' => 45.00,
            'notes' => 'Updated offer',
        ]);

    $response->assertSuccessful();
    expect($offer->fresh()->offered_price)->toBe(45.00);
    expect($offer->fresh()->notes)->toBe('Updated offer');
});

test('driver cannot update accepted offer', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $offer = TripOffer::factory()->accepted()->create([
        'trip_id' => $trip->id,
        'driver_id' => $driver->id,
        'vehicle_id' => $vehicle->id,
    ]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/trips/{$trip->id}/offers/{$offer->id}", [
            'offered_price' => 45.00,
        ]);

    $response->assertUnprocessable();
});

test('driver cannot update other drivers offer', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $otherDriverUser = User::factory()->create(['type' => UserType::Driver]);
    $otherDriver = Driver::factory()->create(['user_id' => $otherDriverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $otherDriver->id]);

    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $offer = TripOffer::factory()->pending()->create([
        'trip_id' => $trip->id,
        'driver_id' => $otherDriver->id,
        'vehicle_id' => $vehicle->id,
    ]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/trips/{$trip->id}/offers/{$offer->id}", [
            'offered_price' => 45.00,
        ]);

    $response->assertForbidden();
});

// ==================== Withdraw Offer Tests ====================

test('driver can withdraw their pending offer', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $offer = TripOffer::factory()->pending()->create([
        'trip_id' => $trip->id,
        'driver_id' => $driver->id,
        'vehicle_id' => $vehicle->id,
    ]);

    $response = $this->actingAs($driverUser)
        ->deleteJson("/api/v1/trips/{$trip->id}/offers/{$offer->id}");

    $response->assertNoContent();
    expect($offer->fresh()->status)->toBe(OfferStatus::Withdrawn);
});

test('driver cannot withdraw accepted offer', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $offer = TripOffer::factory()->accepted()->create([
        'trip_id' => $trip->id,
        'driver_id' => $driver->id,
        'vehicle_id' => $vehicle->id,
    ]);

    $response = $this->actingAs($driverUser)
        ->deleteJson("/api/v1/trips/{$trip->id}/offers/{$offer->id}");

    $response->assertUnprocessable();
});

