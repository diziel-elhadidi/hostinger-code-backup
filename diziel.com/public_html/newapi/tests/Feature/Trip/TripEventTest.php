<?php

use App\Events\Trip\TripAccepted;
use App\Events\Trip\TripCancelled;
use App\Events\Trip\TripCompleted;
use App\Events\Trip\TripCreated;
use App\Events\Trip\TripOfferAccepted;
use App\Events\Trip\TripOfferCreated;
use App\Events\Trip\TripOfferRejected;
use App\Events\Trip\TripStarted;
use App\Events\Trip\TripUpdated;
use App\Enums\Trip\Status;
use App\Enums\TripOffer\Status as OfferStatus;
use App\Enums\UserType;
use App\Enums\VehicleType;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\User;
use App\Models\Vehicle;
use Illuminate\Support\Facades\Event;

uses(\Illuminate\Foundation\Testing\RefreshDatabase::class);

beforeEach(function () {
    Event::fake();
});

test('TripCreated event is dispatched when trip is created', function () {
    $user = User::factory()->create(['type' => UserType::User]);

    $this->actingAs($user)
        ->postJson('/api/v1/trips', [
            'pickup_address' => '123 Main St',
            'pickup_lat' => 40.7128,
            'pickup_lng' => -74.0060,
            'destination_address' => '456 Oak Ave',
            'destination_lat' => 40.7580,
            'destination_lng' => -73.9855,
            'vehicle_type' => VehicleType::Sedan->value,
            'base_price' => 50.00,
        ]);

    Event::assertDispatched(TripCreated::class, function ($event) use ($user) {
        return $event->trip->user_id === $user->id
            && $event->user->id === $user->id;
    });
});

test('TripUpdated event is dispatched when trip is updated', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->create(['user_id' => $user->id, 'status' => Status::Pending]);

    $this->actingAs($user)
        ->putJson("/api/v1/trips/{$trip->id}", [
            'pickup_address' => 'Updated Address',
            'base_price' => 75.00,
        ]);

    Event::assertDispatched(TripUpdated::class, function ($event) use ($user, $trip) {
        return $event->trip->id === $trip->id
            && $event->user->id === $user->id
            && !empty($event->changes);
    });
});

test('TripAccepted and TripOfferAccepted events are dispatched when offer is accepted', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);
    $offer = TripOffer::factory()->create([
        'trip_id' => $trip->id,
        'driver_id' => $driver->id,
        'vehicle_id' => $vehicle->id,
        'status' => OfferStatus::Pending,
    ]);

    $this->actingAs($user)
        ->postJson("/api/v1/trips/{$trip->id}/accept-offer", [
            'offer_id' => $offer->id,
        ]);

    Event::assertDispatched(TripAccepted::class, function ($event) use ($trip, $offer, $user) {
        return $event->trip->id === $trip->id
            && $event->offer->id === $offer->id
            && $event->user->id === $user->id;
    });

    Event::assertDispatched(TripOfferAccepted::class, function ($event) use ($trip, $offer, $user) {
        return $event->trip->id === $trip->id
            && $event->offer->id === $offer->id
            && $event->user->id === $user->id;
    });
});

test('TripStarted event is dispatched when trip is started', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);
    $trip = Trip::factory()->accepted()->create([
        'user_id' => $user->id,
        'accepted_driver_id' => $driver->id,
        'accepted_vehicle_id' => $vehicle->id,
    ]);

    $this->actingAs($driverUser)
        ->postJson("/api/v1/trips/{$trip->id}/start");

    Event::assertDispatched(TripStarted::class, function ($event) use ($trip, $driverUser) {
        return $event->trip->id === $trip->id
            && $event->user->id === $driverUser->id;
    });
});

test('TripCompleted event is dispatched when trip is completed', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);
    $trip = Trip::factory()->started()->create([
        'user_id' => $user->id,
        'accepted_driver_id' => $driver->id,
        'accepted_vehicle_id' => $vehicle->id,
    ]);

    $this->actingAs($driverUser)
        ->postJson("/api/v1/trips/{$trip->id}/complete");

    Event::assertDispatched(TripCompleted::class, function ($event) use ($trip, $driverUser) {
        return $event->trip->id === $trip->id
            && $event->driver->id === $driverUser->id;
    });
});

test('TripCancelled event is dispatched when trip is cancelled', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $this->actingAs($user)
        ->postJson("/api/v1/trips/{$trip->id}/cancel", [
            'cancellation_reason' => 'Changed my mind',
        ]);

    Event::assertDispatched(TripCancelled::class, function ($event) use ($trip, $user) {
        return $event->trip->id === $trip->id
            && $event->user->id === $user->id
            && $event->reason === 'Changed my mind';
    });
});

test('TripOfferCreated event is dispatched when offer is created', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);

    $this->actingAs($driverUser)
        ->postJson("/api/v1/trips/{$trip->id}/offers", [
            'vehicle_id' => $vehicle->id,
            'offered_price' => 60.00,
            'notes' => 'I can do this trip',
        ]);

    Event::assertDispatched(TripOfferCreated::class, function ($event) use ($trip, $driverUser) {
        return $event->trip->id === $trip->id
            && $event->driver->id === $driverUser->id
            && $event->offer->driver_id === $event->driver->id;
    });
});

test('TripOfferRejected event is dispatched when offer is withdrawn', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);
    $trip = Trip::factory()->pending()->create(['user_id' => $user->id]);
    $offer = TripOffer::factory()->create([
        'trip_id' => $trip->id,
        'driver_id' => $driver->id,
        'vehicle_id' => $vehicle->id,
        'status' => OfferStatus::Pending,
    ]);

    $this->actingAs($driverUser)
        ->deleteJson("/api/v1/trips/{$trip->id}/offers/{$offer->id}");

    Event::assertDispatched(TripOfferRejected::class, function ($event) use ($trip, $offer, $driverUser) {
        return $event->trip->id === $trip->id
            && $event->offer->id === $offer->id
            && $event->user->id === $driverUser->id;
    });
});

