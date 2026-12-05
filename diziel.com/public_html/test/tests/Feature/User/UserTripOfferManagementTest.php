<?php

namespace Tests\Feature\User;

use App\Enums\Trip\Status;
use App\Enums\TripOffer\Status as OfferStatus;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\User;
use App\Models\Vehicle;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class UserTripOfferManagementTest extends TestCase
{
    use RefreshDatabase;

    /** @test */
    public function user_can_view_offers_for_their_trip()
    {
        $user = User::factory()->create();
        $trip = Trip::factory()->create([
            'user_id' => $user->id,
            'status' => Status::Pending,
        ]);

        $driver = Driver::factory()->create();
        $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

        TripOffer::factory()->count(3)->create([
            'trip_id' => $trip->id,
            'driver_id' => $driver->id,
            'vehicle_id' => $vehicle->id,
        ]);

        $response = $this->actingAs($user)
            ->getJson("/api/v1/trips/{$trip->id}/offers");

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data');
    }

    /** @test */
    public function user_can_accept_offer()
    {
        $user = User::factory()->create();
        $trip = Trip::factory()->create([
            'user_id' => $user->id,
            'status' => Status::Pending,
        ]);

        $driver = Driver::factory()->create();
        $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

        $offer = TripOffer::factory()->create([
            'trip_id' => $trip->id,
            'driver_id' => $driver->id,
            'vehicle_id' => $vehicle->id,
            'status' => OfferStatus::Pending,
        ]);

        $response = $this->actingAs($user)
            ->postJson("/api/v1/trips/{$trip->id}/accept-offer", [
                'offer_id' => $offer->id,
            ]);

        $response->assertStatus(200);

        $this->assertDatabaseHas('trips', [
            'id' => $trip->id,
            'status' => Status::Accepted->value,
            'accepted_driver_id' => $driver->id,
            'accepted_vehicle_id' => $vehicle->id,
        ]);

        $this->assertDatabaseHas('trip_offers', [
            'id' => $offer->id,
            'status' => OfferStatus::Accepted->value,
        ]);
    }

    /** @test */
    public function accepting_offer_rejects_other_pending_offers()
    {
        $user = User::factory()->create();
        $trip = Trip::factory()->create([
            'user_id' => $user->id,
            'status' => Status::Pending,
        ]);

        $driver1 = Driver::factory()->create();
        $vehicle1 = Vehicle::factory()->create(['driver_id' => $driver1->id]);
        $driver2 = Driver::factory()->create();
        $vehicle2 = Vehicle::factory()->create(['driver_id' => $driver2->id]);

        $offer1 = TripOffer::factory()->create([
            'trip_id' => $trip->id,
            'driver_id' => $driver1->id,
            'vehicle_id' => $vehicle1->id,
            'status' => OfferStatus::Pending,
        ]);

        $offer2 = TripOffer::factory()->create([
            'trip_id' => $trip->id,
            'driver_id' => $driver2->id,
            'vehicle_id' => $vehicle2->id,
            'status' => OfferStatus::Pending,
        ]);

        $this->actingAs($user)
            ->postJson("/api/v1/trips/{$trip->id}/accept-offer", [
                'offer_id' => $offer1->id,
            ]);

        $this->assertDatabaseHas('trip_offers', [
            'id' => $offer1->id,
            'status' => OfferStatus::Accepted->value,
        ]);

        $this->assertDatabaseHas('trip_offers', [
            'id' => $offer2->id,
            'status' => OfferStatus::Rejected->value,
        ]);
    }

    /** @test */
    public function user_cannot_accept_offer_for_non_pending_trip()
    {
        $user = User::factory()->create();
        $trip = Trip::factory()->create([
            'user_id' => $user->id,
            'status' => Status::Accepted,
        ]);

        $driver = Driver::factory()->create();
        $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

        $offer = TripOffer::factory()->create([
            'trip_id' => $trip->id,
            'driver_id' => $driver->id,
            'vehicle_id' => $vehicle->id,
        ]);

        $response = $this->actingAs($user)
            ->postJson("/api/v1/trips/{$trip->id}/accept-offer", [
                'offer_id' => $offer->id,
            ]);

        $response->assertStatus(403);
    }

    /** @test */
    public function user_cannot_view_offers_for_other_users_trip()
    {
        $user1 = User::factory()->create();
        $user2 = User::factory()->create();
        $trip = Trip::factory()->create(['user_id' => $user2->id]);

        $response = $this->actingAs($user1)
            ->getJson("/api/v1/trips/{$trip->id}/offers");

        $response->assertStatus(403);
    }

    /** @test */
    public function user_can_start_accepted_trip()
    {
        $user = User::factory()->create();
        $driver = Driver::factory()->create();
        $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

        $trip = Trip::factory()->create([
            'user_id' => $user->id,
            'status' => Status::Accepted,
            'accepted_driver_id' => $driver->id,
            'accepted_vehicle_id' => $vehicle->id,
        ]);

        $response = $this->actingAs($user)
            ->postJson("/api/v1/trips/{$trip->id}/start");

        $response->assertStatus(200);

        $this->assertDatabaseHas('trips', [
            'id' => $trip->id,
            'status' => Status::Started->value,
        ]);
        $this->assertNotNull($trip->fresh()->started_at);
    }
}
