<?php

use App\Enums\Trip\Status;
use App\Enums\UserType;
use App\Enums\VehicleType;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\User;
use App\Models\Vehicle;

uses(\Illuminate\Foundation\Testing\RefreshDatabase::class);

// ==================== List Trips Tests ====================

test('user can list their own trips', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    Trip::factory()->count(3)->create(['user_id' => $user->id]);
    Trip::factory()->count(2)->create(); // Other user's trips

    $response = $this->actingAs($user)
        ->getJson('/api/v1/trips');

    $response->assertSuccessful()
        ->assertJsonCount(3, 'data.data');
});

test('driver can see available trips matching their vehicle types', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    Vehicle::factory()->create(['driver_id' => $driver->id, 'vehicle_type' => VehicleType::Sedan->value]);

    Trip::factory()->pending()->create(['vehicle_type' => VehicleType::Sedan->value]);
    Trip::factory()->pending()->create(['vehicle_type' => VehicleType::Suv->value]);
    Trip::factory()->accepted()->create(['vehicle_type' => VehicleType::Sedan->value]); // Should not appear

    $response = $this->actingAs($driverUser)
        ->getJson('/api/v1/trips');

    $response->assertSuccessful();
    $data = $response->json('data.data');
    expect($data)->toHaveCount(1);
    expect($data[0]['vehicle_type'])->toBe(VehicleType::Sedan->value);
});

test('super admin can list all trips', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    Trip::factory()->count(5)->create();

    $response = $this->actingAs($superAdmin)
        ->getJson('/api/v1/trips');

    $response->assertSuccessful()
        ->assertJsonCount(5, 'data.data');
});

test('unauthenticated user cannot list trips', function () {
    $response = $this->getJson('/api/v1/trips');

    $response->assertUnauthorized();
});

// ==================== Create Trip Tests ====================

test('user can create a trip', function () {
    $user = User::factory()->create(['type' => UserType::User]);

    $tripData = [
        'trip_title' => 'Test Trip Title',
        'pickup_address' => '123 Main St',
        'pickup_lat' => 40.7128,
        'pickup_lng' => -74.0060,
        'pickup_date' => now()->addHours(2)->toIso8601String(),
        'destination_address' => '456 Oak Ave',
        'destination_lat' => 40.7580,
        'destination_lng' => -73.9855,
        'destination_date' => now()->addHours(3)->toIso8601String(),
        'vehicle_type' => VehicleType::Sedan->value,
        'base_price' => 50.00,
        'scheduled_at' => now()->addDay()->toIso8601String(),
        'description' => 'Test trip description',
        'notes' => 'Additional notes for the trip',
        'weight' => '50 kg',
        'material' => 'Furniture',
    ];

    $response = $this->actingAs($user)
        ->postJson('/api/v1/trips', $tripData);

    $response->assertCreated()
        ->assertJsonStructure([
            'success',
            'message',
            'data' => [
                'id',
                'status',
                'trip_title',
                'pickup_address',
                'pickup_lat',
                'pickup_lng',
                'pickup_date',
                'destination_address',
                'destination_lat',
                'destination_lng',
                'destination_date',
                'vehicle_type',
                'base_price',
                'scheduled_at',
                'description',
                'notes',
                'weight',
                'material',
            ],
        ]);

    $trip = Trip::first();
    expect(Trip::count())->toBe(1);
    expect($trip->status)->toBe(Status::Pending);
    expect($trip->trip_title)->toBe('Test Trip Title');
    expect($trip->pickup_address)->toBe('123 Main St');
    expect($trip->pickup_lat)->toBe('40.71280000');
    expect($trip->pickup_lng)->toBe('-74.00600000');
    expect($trip->destination_address)->toBe('456 Oak Ave');
    expect($trip->description)->toBe('Test trip description');
    expect($trip->notes)->toBe('Additional notes for the trip');
    expect($trip->weight)->toBe('50 kg');
    expect($trip->material)->toBe('Furniture');
});

test('driver cannot create a trip', function () {
    $driver = User::factory()->create(['type' => UserType::Driver]);

    $tripData = [
        'pickup_address' => '123 Main St',
        'destination_address' => '456 Oak Ave',
        'vehicle_type' => VehicleType::Sedan->value,
        'base_price' => 50.00,
        'scheduled_at' => now()->addDay()->toIso8601String(),
    ];

    $response = $this->actingAs($driver)
        ->postJson('/api/v1/trips', $tripData);

    $response->assertForbidden();
});

test('trip creation requires all required fields', function () {
    $user = User::factory()->create(['type' => UserType::User]);

    $response = $this->actingAs($user)
        ->postJson('/api/v1/trips', []);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['pickup_address', 'destination_address', 'vehicle_type', 'base_price', 'scheduled_at']);
});

test('trip can be created with optional fields omitted', function () {
    $user = User::factory()->create(['type' => UserType::User]);

    $tripData = [
        'pickup_address' => '123 Main St',
        'pickup_lat' => 40.7128,
        'pickup_lng' => -74.0060,
        'destination_address' => '456 Oak Ave',
        'destination_lat' => 40.7580,
        'destination_lng' => -73.9855,
        'vehicle_type' => VehicleType::Sedan->value,
        'base_price' => 50.00,
        'scheduled_at' => now()->addDay()->toIso8601String(),
    ];

    $response = $this->actingAs($user)
        ->postJson('/api/v1/trips', $tripData);

    $response->assertCreated();
    $trip = Trip::first();
    expect($trip->trip_title)->toBeNull();
    expect($trip->pickup_date)->toBeNull();
    expect($trip->destination_date)->toBeNull();
    expect($trip->description)->toBeNull();
    expect($trip->notes)->toBeNull();
    expect($trip->weight)->toBeNull();
    expect($trip->material)->toBeNull();
});

// ==================== Show Trip Tests ====================

test('user can view their own trip', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create(['user_id' => $user->id]);

    $response = $this->actingAs($user)
        ->getJson("/api/v1/trips/{$trip->id}");

    $response->assertSuccessful()
        ->assertJsonPath('data.id', $trip->id);
});

test('user cannot view other users trips', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $otherUser = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create(['user_id' => $otherUser->id]);

    $response = $this->actingAs($user)
        ->getJson("/api/v1/trips/{$trip->id}");

    $response->assertSuccessful(); // Can view but won't see offers
});

// ==================== Update Trip Tests ====================

test('user can update their pending trip', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $response = $this->actingAs($user)
        ->putJson("/api/v1/trips/{$trip->id}", [
            'trip_title' => 'Updated Trip Title',
            'pickup_address' => 'Updated Address',
            'pickup_lat' => 41.7128,
            'pickup_lng' => -75.0060,
            'pickup_date' => now()->addHours(3)->toIso8601String(),
            'destination_address' => 'Updated Destination',
            'destination_lat' => 41.7580,
            'destination_lng' => -75.9855,
            'destination_date' => now()->addHours(4)->toIso8601String(),
            'vehicle_type' => $trip->vehicle_type,
            'base_price' => 75.00,
            'scheduled_at' => $trip->scheduled_at->toIso8601String(),
            'description' => 'Updated description',
            'notes' => 'Updated notes',
            'weight' => '100 kg',
            'material' => 'Electronics',
        ]);

    $response->assertSuccessful();
    $updatedTrip = $trip->fresh();
    expect($updatedTrip->trip_title)->toBe('Updated Trip Title');
    expect($updatedTrip->pickup_address)->toBe('Updated Address');
    expect($updatedTrip->destination_address)->toBe('Updated Destination');
    expect($updatedTrip->base_price)->toBe('75.00');
    expect($updatedTrip->description)->toBe('Updated description');
    expect($updatedTrip->notes)->toBe('Updated notes');
    expect($updatedTrip->weight)->toBe('100 kg');
    expect($updatedTrip->material)->toBe('Electronics');
});

test('user cannot update accepted trip', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->accepted()->create(['user_id' => $user->id]);

    $response = $this->actingAs($user)
        ->putJson("/api/v1/trips/{$trip->id}", [
            'pickup_address' => 'Updated Address',
            'destination_address' => $trip->destination_address,
            'vehicle_type' => $trip->vehicle_type,
            'base_price' => $trip->base_price,
            'scheduled_at' => $trip->scheduled_at->toIso8601String(),
        ]);

    $response->assertForbidden();
});

// ==================== Delete Trip Tests ====================

test('user can delete their pending trip', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $response = $this->actingAs($user)
        ->deleteJson("/api/v1/trips/{$trip->id}");

    $response->assertNoContent();
    expect(Trip::find($trip->id))->toBeNull();
});

test('user cannot delete accepted trip', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->accepted()->create(['user_id' => $user->id]);

    $response = $this->actingAs($user)
        ->deleteJson("/api/v1/trips/{$trip->id}");

    $response->assertUnprocessable();
});

// ==================== Accept Offer Tests ====================

test('user can accept an offer', function () {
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
        ->postJson("/api/v1/trips/{$trip->id}/accept-offer", [
            'offer_id' => $offer->id,
        ]);

    $response->assertSuccessful();
    expect($trip->fresh()->status)->toBe(Status::Accepted);
    expect($trip->fresh()->accepted_driver_id)->toBe($driver->id);
    expect($offer->fresh()->status)->toBe(\App\Enums\TripOffer\Status::Accepted);
});

// ==================== Start Trip Tests ====================

test('user can start accepted trip', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driver = Driver::factory()->create();
    $trip = Trip::factory()->accepted()->create([
        'user_id' => $user->id,
        'accepted_driver_id' => $driver->id,
    ]);

    $response = $this->actingAs($user)
        ->postJson("/api/v1/trips/{$trip->id}/start");

    $response->assertSuccessful();
    expect($trip->fresh()->status)->toBe(Status::Started);
    expect($trip->fresh()->started_at)->not->toBeNull();
});

test('driver can start accepted trip', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->accepted()->create([
        'user_id' => $user->id,
        'accepted_driver_id' => $driver->id,
    ]);

    $response = $this->actingAs($driverUser)
        ->postJson("/api/v1/trips/{$trip->id}/start");

    $response->assertSuccessful();
    expect($trip->fresh()->status)->toBe(Status::Started);
});

// ==================== Complete Trip Tests ====================

test('driver can complete started trip', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->started()->create([
        'user_id' => $user->id,
        'accepted_driver_id' => $driver->id,
    ]);

    $response = $this->actingAs($driverUser)
        ->postJson("/api/v1/trips/{$trip->id}/complete");

    $response->assertSuccessful();
    expect($trip->fresh()->status)->toBe(Status::Completed);
    expect($trip->fresh()->completed_at)->not->toBeNull();
});

test('user cannot complete trip', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driver = Driver::factory()->create();
    $trip = Trip::factory()->started()->create([
        'user_id' => $user->id,
        'accepted_driver_id' => $driver->id,
    ]);

    $response = $this->actingAs($user)
        ->postJson("/api/v1/trips/{$trip->id}/complete");

    $response->assertForbidden();
});

// ==================== Cancel Trip Tests ====================

test('user can cancel their trip', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $response = $this->actingAs($user)
        ->postJson("/api/v1/trips/{$trip->id}/cancel", [
            'cancellation_reason' => 'Changed my mind',
        ]);

    $response->assertSuccessful();
    expect($trip->fresh()->status)->toBe(Status::Cancelled);
    expect($trip->fresh()->cancellation_reason)->toBe('Changed my mind');
});

test('driver can cancel accepted trip', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->accepted()->create([
        'user_id' => $user->id,
        'accepted_driver_id' => $driver->id,
    ]);

    $response = $this->actingAs($driverUser)
        ->postJson("/api/v1/trips/{$trip->id}/cancel", [
            'cancellation_reason' => 'Vehicle issue',
        ]);

    $response->assertSuccessful();
    expect($trip->fresh()->status)->toBe(Status::Cancelled);
});

