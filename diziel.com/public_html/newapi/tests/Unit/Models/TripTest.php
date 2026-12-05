<?php

namespace Tests\Unit\Models;

use App\Enums\Trip\Status;
use App\Enums\TripOffer\Status as OfferStatus;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\Vehicle;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TripTest extends TestCase
{
    use RefreshDatabase;

    /** @test */
    public function trip_can_accept_offer()
    {
        $trip = Trip::factory()->create(['status' => Status::Pending]);
        $driver = Driver::factory()->create();
        $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

        $offer = TripOffer::factory()->create([
            'trip_id' => $trip->id,
            'driver_id' => $driver->id,
            'vehicle_id' => $vehicle->id,
            'status' => OfferStatus::Pending,
        ]);

        // Create another pending offer
        $otherOffer = TripOffer::factory()->create([
            'trip_id' => $trip->id,
            'status' => OfferStatus::Pending,
        ]);

        $result = $trip->acceptOffer($offer);

        $this->assertTrue($result);
        $this->assertEquals(Status::Accepted, $trip->fresh()->status);
        $this->assertEquals($driver->id, $trip->fresh()->accepted_driver_id);
        $this->assertEquals($vehicle->id, $trip->fresh()->accepted_vehicle_id);

        // Check offer is accepted
        $this->assertEquals(OfferStatus::Accepted, $offer->fresh()->status);

        // Check other offer is rejected
        $this->assertEquals(OfferStatus::Rejected, $otherOffer->fresh()->status);
    }

    /** @test */
    public function trip_cannot_accept_offer_if_not_pending()
    {
        $trip = Trip::factory()->create(['status' => Status::Accepted]);
        $offer = TripOffer::factory()->create([
            'trip_id' => $trip->id,
            'status' => OfferStatus::Pending,
        ]);

        $result = $trip->acceptOffer($offer);

        $this->assertFalse($result);
    }

    /** @test */
    public function trip_can_be_cancelled()
    {
        $trip = Trip::factory()->create(['status' => Status::Pending]);

        $result = $trip->cancel(null, 'Plans changed');

        $this->assertTrue($result);
        $this->assertEquals(Status::Cancelled, $trip->fresh()->status);
        $this->assertEquals('Plans changed', $trip->fresh()->cancellation_reason);
        $this->assertNotNull($trip->fresh()->cancelled_at);
    }

    /** @test */
    public function completed_trip_cannot_be_cancelled()
    {
        $trip = Trip::factory()->create(['status' => Status::Completed]);

        $result = $trip->cancel();

        $this->assertFalse($result);
        $this->assertEquals(Status::Completed, $trip->fresh()->status);
    }

    /** @test */
    public function trip_has_offers_relationship()
    {
        $trip = Trip::factory()->create();
        TripOffer::factory()->count(3)->create(['trip_id' => $trip->id]);

        $this->assertCount(3, $trip->offers);
    }

    /** @test */
    public function trip_has_user_relationship()
    {
        $trip = Trip::factory()->create();

        $this->assertInstanceOf(\App\Models\User::class, $trip->user);
    }

    /** @test */
    public function trip_has_accepted_driver_relationship()
    {
        $driver = Driver::factory()->create();
        $trip = Trip::factory()->create([
            'status' => Status::Accepted,
            'accepted_driver_id' => $driver->id,
        ]);

        $this->assertInstanceOf(Driver::class, $trip->acceptedDriver);
        $this->assertEquals($driver->id, $trip->acceptedDriver->id);
    }

    /** @test */
    public function trip_casts_status_to_enum()
    {
        $trip = Trip::factory()->create(['status' => Status::Pending]);

        $this->assertInstanceOf(Status::class, $trip->status);
        $this->assertEquals(Status::Pending, $trip->status);
    }

    /** @test */
    public function trip_casts_dates_correctly()
    {
        $trip = Trip::factory()->create([
            'scheduled_at' => now()->addDay(),
            'pickup_date' => now()->addHours(2),
            'destination_date' => now()->addHours(3),
            'accepted_at' => now(),
            'started_at' => now()->addHours(1),
            'completed_at' => now()->addHours(4),
            'cancelled_at' => null,
        ]);

        $this->assertInstanceOf(\Carbon\Carbon::class, $trip->scheduled_at);
        $this->assertInstanceOf(\Carbon\Carbon::class, $trip->pickup_date);
        $this->assertInstanceOf(\Carbon\Carbon::class, $trip->destination_date);
        $this->assertInstanceOf(\Carbon\Carbon::class, $trip->accepted_at);
        $this->assertInstanceOf(\Carbon\Carbon::class, $trip->started_at);
        $this->assertInstanceOf(\Carbon\Carbon::class, $trip->completed_at);
    }

    /** @test */
    public function trip_has_all_optional_fields()
    {
        $trip = Trip::factory()->create([
            'trip_title' => 'Test Trip',
            'description' => 'Test description',
            'notes' => 'Test notes',
            'weight' => '50 kg',
            'material' => 'Furniture',
        ]);

        $this->assertEquals('Test Trip', $trip->trip_title);
        $this->assertEquals('Test description', $trip->description);
        $this->assertEquals('Test notes', $trip->notes);
        $this->assertEquals('50 kg', $trip->weight);
        $this->assertEquals('Furniture', $trip->material);
    }

    /** @test */
    public function trip_casts_coordinates_correctly()
    {
        $trip = Trip::factory()->create([
            'pickup_lat' => 40.7128,
            'pickup_lng' => -74.0060,
            'destination_lat' => 40.7580,
            'destination_lng' => -73.9855,
        ]);

        // Coordinates are cast to decimal:8, so they should be strings with 8 decimal places
        $this->assertIsString($trip->pickup_lat);
        $this->assertIsString($trip->pickup_lng);
        $this->assertIsString($trip->destination_lat);
        $this->assertIsString($trip->destination_lng);
    }

    /** @test */
    public function trip_casts_base_price_correctly()
    {
        $trip = Trip::factory()->create([
            'base_price' => 50.75,
        ]);

        // Base price is cast to decimal:2
        $this->assertEquals('50.75', $trip->base_price);
    }

    /** @test */
    public function trip_has_cancelled_by_relationship()
    {
        $user = \App\Models\User::factory()->create();
        $trip = Trip::factory()->cancelled()->create([
            'cancelled_by' => $user->id,
        ]);

        $this->assertInstanceOf(\App\Models\User::class, $trip->cancelledByUser);
        $this->assertEquals($user->id, $trip->cancelledByUser->id);
    }
}
