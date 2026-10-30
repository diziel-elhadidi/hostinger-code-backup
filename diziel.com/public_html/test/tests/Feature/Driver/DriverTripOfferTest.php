<?php

namespace Tests\Feature\Driver;

use App\Enums\Trip\Status;
use App\Enums\TripOffer\Status as OfferStatus;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\User;
use App\Models\Vehicle;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DriverTripOfferTest extends TestCase
{
    use RefreshDatabase;

    /** @test */
    public function driver_can_create_offer_on_pending_trip()
    {
        $driverUser = User::factory()->create();
        $driverUser->assignRole('driver');
        $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
        $vehicle = Vehicle::factory()->create([
            'driver_id' => $driver->id,
            'is_verified' => true,
        ]);

        $trip = Trip::factory()->create(['status' => Status::Pending]);

        $response = $this->actingAs($driverUser)
            ->postJson("/api/v1/trips/{$trip->id}/offers", [
                'offered_price' => 30.00,
                'vehicle_id' => $vehicle->id,
                'notes' => 'I can pick you up early',
            ]);

        $response->assertStatus(201)
            ->assertJsonStructure([
                'success',
                'message',
                'data' => [
                    'id',
                    'trip_id',
                    'driver_id',
                    'vehicle_id',
                    'offered_price',
                    'status',
                ],
            ]);

        $this->assertDatabaseHas('trip_offers', [
            'trip_id' => $trip->id,
            'driver_id' => $driver->id,
            'offered_price' => 30.00,
            'status' => OfferStatus::Pending->value,
        ]);
    }

    /** @test */
    public function driver_can_update_pending_offer()
    {
        $driverUser = User::factory()->create();
        $driverUser->assignRole('driver');
        $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
        $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

        $trip = Trip::factory()->create(['status' => Status::Pending]);

        $offer = TripOffer::factory()->create([
            'trip_id' => $trip->id,
            'driver_id' => $driver->id,
            'vehicle_id' => $vehicle->id,
            'offered_price' => 30.00,
            'status' => OfferStatus::Pending,
        ]);

        $response = $this->actingAs($driverUser)
            ->putJson("/api/v1/trips/{$trip->id}/offers/{$offer->id}", [
                'offered_price' => 28.00,
                'notes' => 'Updated offer',
            ]);

        $response->assertStatus(200);

        $this->assertDatabaseHas('trip_offers', [
            'id' => $offer->id,
            'offered_price' => 28.00,
            'notes' => 'Updated offer',
        ]);
    }

    /** @test */
    public function driver_can_withdraw_pending_offer()
    {
        $driverUser = User::factory()->create();
        $driverUser->assignRole('driver');
        $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
        $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

        $trip = Trip::factory()->create(['status' => Status::Pending]);

        $offer = TripOffer::factory()->create([
            'trip_id' => $trip->id,
            'driver_id' => $driver->id,
            'vehicle_id' => $vehicle->id,
            'status' => OfferStatus::Pending,
        ]);

        $response = $this->actingAs($driverUser)
            ->postJson("/api/v1/trips/{$trip->id}/offers/{$offer->id}/withdraw");

        $response->assertStatus(200);

        $this->assertDatabaseHas('trip_offers', [
            'id' => $offer->id,
            'status' => OfferStatus::Withdrawn->value,
        ]);
    }

    /** @test */
    public function driver_cannot_create_multiple_pending_offers_on_same_trip()
    {
        $driverUser = User::factory()->create();
        $driverUser->assignRole('driver');
        $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
        $vehicle = Vehicle::factory()->create([
            'driver_id' => $driver->id,
            'is_verified' => true,
        ]);

        $trip = Trip::factory()->create(['status' => Status::Pending]);

        // Create first offer
        TripOffer::factory()->create([
            'trip_id' => $trip->id,
            'driver_id' => $driver->id,
            'vehicle_id' => $vehicle->id,
            'status' => OfferStatus::Pending,
        ]);

        // Try to create second offer
        $response = $this->actingAs($driverUser)
            ->postJson("/api/v1/trips/{$trip->id}/offers", [
                'offered_price' => 35.00,
                'vehicle_id' => $vehicle->id,
                'notes' => 'Another offer',
            ]);

        $response->assertStatus(422);
    }

    /** @test */
    public function driver_cannot_update_accepted_offer()
    {
        $driverUser = User::factory()->create();
        $driverUser->assignRole('driver');
        $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
        $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

        $trip = Trip::factory()->create(['status' => Status::Accepted]);

        $offer = TripOffer::factory()->create([
            'trip_id' => $trip->id,
            'driver_id' => $driver->id,
            'vehicle_id' => $vehicle->id,
            'status' => OfferStatus::Accepted,
        ]);

        $response = $this->actingAs($driverUser)
            ->putJson("/api/v1/trips/{$trip->id}/offers/{$offer->id}", [
                'offered_price' => 28.00,
            ]);

        $response->assertStatus(403);
    }

    /** @test */
    public function driver_cannot_create_offer_on_non_pending_trip()
    {
        $driverUser = User::factory()->create();
        $driverUser->assignRole('driver');
        $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
        $vehicle = Vehicle::factory()->create([
            'driver_id' => $driver->id,
            'is_verified' => true,
        ]);

        $trip = Trip::factory()->create(['status' => Status::Accepted]);

        $response = $this->actingAs($driverUser)
            ->postJson("/api/v1/trips/{$trip->id}/offers", [
                'offered_price' => 30.00,
                'vehicle_id' => $vehicle->id,
            ]);

        $response->assertStatus(403);
    }

    /** @test */
    public function offer_creation_validates_required_fields()
    {
        $driverUser = User::factory()->create();
        $driverUser->assignRole('driver');
        $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

        $trip = Trip::factory()->create(['status' => Status::Pending]);

        $response = $this->actingAs($driverUser)
            ->postJson("/api/v1/trips/{$trip->id}/offers", []);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['offered_price', 'vehicle_id']);
    }

    /** @test */
    public function driver_can_start_accepted_trip()
    {
        $driverUser = User::factory()->create();
        $driverUser->assignRole('driver');
        $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
        $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

        $trip = Trip::factory()->create([
            'status' => Status::Accepted,
            'accepted_driver_id' => $driver->id,
            'accepted_vehicle_id' => $vehicle->id,
        ]);

        $response = $this->actingAs($driverUser)
            ->postJson("/api/v1/trips/{$trip->id}/start");

        $response->assertStatus(200);

        $this->assertDatabaseHas('trips', [
            'id' => $trip->id,
            'status' => Status::Started->value,
        ]);
    }

    /** @test */
    public function driver_can_complete_started_trip()
    {
        $driverUser = User::factory()->create();
        $driverUser->assignRole('driver');
        $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
        $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

        $trip = Trip::factory()->create([
            'status' => Status::Started,
            'accepted_driver_id' => $driver->id,
            'accepted_vehicle_id' => $vehicle->id,
        ]);

        $response = $this->actingAs($driverUser)
            ->postJson("/api/v1/trips/{$trip->id}/complete");

        $response->assertStatus(200);

        $this->assertDatabaseHas('trips', [
            'id' => $trip->id,
            'status' => Status::Completed->value,
        ]);
        $this->assertNotNull($trip->fresh()->completed_at);
    }

    /** @test */
    public function only_accepted_driver_can_complete_trip()
    {
        $driverUser1 = User::factory()->create();
        $driverUser1->assignRole('driver');
        $driver1 = Driver::factory()->create(['user_id' => $driverUser1->id]);

        $driverUser2 = User::factory()->create();
        $driverUser2->assignRole('driver');
        $driver2 = Driver::factory()->create(['user_id' => $driverUser2->id]);

        $vehicle = Vehicle::factory()->create(['driver_id' => $driver1->id]);

        $trip = Trip::factory()->create([
            'status' => Status::Started,
            'accepted_driver_id' => $driver1->id,
            'accepted_vehicle_id' => $vehicle->id,
        ]);

        // Driver 2 tries to complete Driver 1's trip
        $response = $this->actingAs($driverUser2)
            ->postJson("/api/v1/trips/{$trip->id}/complete");

        $response->assertStatus(403);
    }
}
