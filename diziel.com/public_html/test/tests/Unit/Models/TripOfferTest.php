<?php

namespace Tests\Unit\Models;

use App\Enums\TripOffer\Status;
use App\Models\Driver;
use App\Models\Trip;
use App\Models\TripOffer;
use App\Models\Vehicle;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TripOfferTest extends TestCase
{
    use RefreshDatabase;

    /** @test */
    public function offer_can_be_accepted()
    {
        $offer = TripOffer::factory()->create(['status' => Status::Pending]);

        $result = $offer->accept();

        $this->assertTrue($result);
        $this->assertEquals(Status::Accepted, $offer->fresh()->status);
        $this->assertNotNull($offer->fresh()->accepted_at);
    }

    /** @test */
    public function non_pending_offer_cannot_be_accepted()
    {
        $offer = TripOffer::factory()->create(['status' => Status::Rejected]);

        $result = $offer->accept();

        $this->assertFalse($result);
    }

    /** @test */
    public function offer_can_be_rejected()
    {
        $offer = TripOffer::factory()->create(['status' => Status::Pending]);

        $result = $offer->reject();

        $this->assertTrue($result);
        $this->assertEquals(Status::Rejected, $offer->fresh()->status);
        $this->assertNotNull($offer->fresh()->rejected_at);
    }

    /** @test */
    public function offer_checks_if_expired()
    {
        // Not expired
        $offer1 = TripOffer::factory()->create([
            'expires_at' => now()->addHour(),
        ]);
        $this->assertFalse($offer1->isExpired());

        // Expired
        $offer2 = TripOffer::factory()->create([
            'expires_at' => now()->subHour(),
        ]);
        $this->assertTrue($offer2->isExpired());

        // No expiration
        $offer3 = TripOffer::factory()->create([
            'expires_at' => null,
        ]);
        $this->assertFalse($offer3->isExpired());
    }

    /** @test */
    public function active_scope_filters_non_expired_pending_offers()
    {
        // Active offer (pending, not expired)
        TripOffer::factory()->create([
            'status' => Status::Pending,
            'expires_at' => now()->addHour(),
        ]);

        // Expired offer (pending, expired)
        TripOffer::factory()->create([
            'status' => Status::Pending,
            'expires_at' => now()->subHour(),
        ]);

        // Accepted offer (not pending)
        TripOffer::factory()->create([
            'status' => Status::Accepted,
            'expires_at' => now()->addHour(),
        ]);

        $activeOffers = TripOffer::active()->get();

        $this->assertCount(1, $activeOffers);
    }

    /** @test */
    public function expired_scope_filters_expired_pending_offers()
    {
        // Expired offer
        TripOffer::factory()->create([
            'status' => Status::Pending,
            'expires_at' => now()->subHour(),
        ]);

        // Active offer
        TripOffer::factory()->create([
            'status' => Status::Pending,
            'expires_at' => now()->addHour(),
        ]);

        // No expiration
        TripOffer::factory()->create([
            'status' => Status::Pending,
            'expires_at' => null,
        ]);

        $expiredOffers = TripOffer::expired()->get();

        $this->assertCount(1, $expiredOffers);
    }

    /** @test */
    public function offer_has_trip_relationship()
    {
        $offer = TripOffer::factory()->create();

        $this->assertInstanceOf(Trip::class, $offer->trip);
    }

    /** @test */
    public function offer_has_driver_relationship()
    {
        $offer = TripOffer::factory()->create();

        $this->assertInstanceOf(Driver::class, $offer->driver);
    }

    /** @test */
    public function offer_has_vehicle_relationship()
    {
        $offer = TripOffer::factory()->create();

        $this->assertInstanceOf(Vehicle::class, $offer->vehicle);
    }

    /** @test */
    public function offer_casts_status_to_enum()
    {
        $offer = TripOffer::factory()->create(['status' => Status::Pending]);

        $this->assertInstanceOf(Status::class, $offer->status);
        $this->assertEquals(Status::Pending, $offer->status);
    }

    /** @test */
    public function offer_casts_expires_at_to_datetime()
    {
        $offer = TripOffer::factory()->create([
            'expires_at' => now()->addDay(),
        ]);

        $this->assertInstanceOf(\Carbon\Carbon::class, $offer->expires_at);
    }

    /** @test */
    public function pending_scope_filters_pending_offers()
    {
        TripOffer::factory()->count(2)->create(['status' => Status::Pending]);
        TripOffer::factory()->create(['status' => Status::Accepted]);
        TripOffer::factory()->create(['status' => Status::Rejected]);

        $pendingOffers = TripOffer::pending()->get();

        $this->assertCount(2, $pendingOffers);
    }
}
