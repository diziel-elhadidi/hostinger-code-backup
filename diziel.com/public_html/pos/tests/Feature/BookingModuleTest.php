<?php

namespace Tests\Feature;

use App\Models\Reservation;
use App\Models\ReservationException;
use App\Models\ReservationWorkingHour;
use App\Models\Vendor;
use App\Services\SlotEngineService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class BookingModuleTest extends TestCase
{
    use RefreshDatabase;

    private function createVendor(array $overrides = []): Vendor
    {
        return Vendor::query()->create(array_merge([
            'name'                           => 'Test Venue',
            'slug'                           => 'test-venue-' . uniqid(),
            'status'                         => 'active',
            'is_active'                      => true,
            'reservations_enabled'           => true,
            'reservation_slot_interval'      => 30,
            'reservation_preparation_buffer' => 0,
            'reservation_lead_time_hours'    => 0,
            'reservation_max_future_days'    => 90,
            'reservation_auto_confirm'       => false,
            'reservation_allow_cancellation' => true,
            'reservation_require_phone'      => true,
            'reservation_require_email'      => false,
        ], $overrides));
    }

    private function seedWorkingHours(Vendor $vendor, array $openDays = [1, 2, 3, 4, 5]): void
    {
        // 0=Sun, 1=Mon, ..., 6=Sat
        for ($d = 0; $d <= 6; $d++) {
            ReservationWorkingHour::create([
                'vendor_id'    => $vendor->id,
                'day_of_week'  => $d,
                'is_open'      => in_array($d, $openDays),
                'opening_time' => '10:00:00',
                'closing_time' => '22:00:00',
                'created_at'   => now(),
            ]);
        }
    }

    // ── Slot Engine ────────────────────────────────────────────────────────────

    public function test_slot_engine_generates_slots_for_open_day(): void
    {
        $vendor = $this->createVendor(['reservation_slot_interval' => 30]);
        // Find a Monday in the future
        $date = Carbon::now()->next(Carbon::MONDAY);
        $this->seedWorkingHours($vendor, [1]); // only Monday open

        $engine = app(SlotEngineService::class);
        $slots  = $engine->generateSlots($vendor, $date);

        $this->assertNotEmpty($slots);
        // 10:00 to 22:00 in 30-min steps = 24 slots
        $this->assertCount(24, $slots);
        $this->assertEquals('10:00', $slots[0]['time']);
        $this->assertEquals('21:30', end($slots)['time']);
    }

    public function test_slot_engine_returns_empty_for_closed_day(): void
    {
        $vendor = $this->createVendor();
        $date   = Carbon::now()->next(Carbon::MONDAY);
        $this->seedWorkingHours($vendor, [2, 3, 4, 5]); // Monday closed

        $engine = app(SlotEngineService::class);
        $slots  = $engine->generateSlots($vendor, $date);

        $this->assertEmpty($slots);
    }

    public function test_slot_engine_respects_exception_closed_date(): void
    {
        $vendor = $this->createVendor();
        $date   = Carbon::now()->next(Carbon::MONDAY);
        $this->seedWorkingHours($vendor, [1]); // Monday open

        ReservationException::create([
            'vendor_id'  => $vendor->id,
            'date'       => $date->toDateString(),
            'type'       => 'closed',
            'is_closed'  => true,
            'created_at' => now(),
        ]);

        $engine = app(SlotEngineService::class);
        $slots  = $engine->generateSlots($vendor, $date);

        $this->assertEmpty($slots);
    }

    public function test_slot_engine_marks_full_slots_unavailable(): void
    {
        $vendor = $this->createVendor(['reservation_slot_interval' => 30]);
        $date   = Carbon::now()->next(Carbon::MONDAY);

        ReservationWorkingHour::create([
            'vendor_id'           => $vendor->id,
            'day_of_week'         => 1,
            'is_open'             => true,
            'opening_time'        => '18:00:00',
            'closing_time'        => '18:30:00', // only 1 slot (18:30 is the boundary, not a slot start)
            'max_guests_per_slot' => 4,
            'created_at'          => now(),
        ]);

        // Fill the 18:00 slot
        Reservation::create([
            'vendor_id'        => $vendor->id,
            'reference'        => Reservation::generateReference(),
            'customer_name'    => 'Alice',
            'customer_phone'   => '111',
            'guests_count'     => 4,
            'reservation_date' => $date->toDateString(),
            'reservation_time' => '18:00:00',
            'status'           => 'confirmed',
            'source'           => 'booking',
        ]);

        $engine = app(SlotEngineService::class);
        $slots  = $engine->generateSlots($vendor, $date, 1);

        $this->assertCount(1, $slots);
        $this->assertFalse($slots[0]['available']);
    }

    public function test_slot_engine_returns_empty_for_past_date(): void
    {
        $vendor = $this->createVendor();
        $past   = Carbon::yesterday();
        $this->seedWorkingHours($vendor, range(0, 6));

        $engine = app(SlotEngineService::class);
        $slots  = $engine->generateSlots($vendor, $past);

        $this->assertEmpty($slots);
    }

    // ── Public Booking API ─────────────────────────────────────────────────────

    public function test_booking_page_returns_vendor_info(): void
    {
        $vendor = $this->createVendor();

        $response = $this->getJson('/api/booking/' . $vendor->slug);

        $response->assertOk()
            ->assertJsonPath('data.vendor.slug', $vendor->slug);
    }

    public function test_booking_page_returns_403_when_disabled(): void
    {
        $vendor = $this->createVendor(['reservations_enabled' => false]);

        $response = $this->getJson('/api/booking/' . $vendor->slug);

        $response->assertStatus(403);
    }

    public function test_booking_page_returns_404_for_unknown_slug(): void
    {
        $response = $this->getJson('/api/booking/nonexistent-slug-xyz');

        $response->assertNotFound();
    }

    public function test_slots_endpoint_returns_slots(): void
    {
        $vendor = $this->createVendor(['reservation_slot_interval' => 30, 'reservation_lead_time_hours' => 0]);
        $date   = Carbon::now()->next(Carbon::MONDAY);
        $this->seedWorkingHours($vendor, [1]);

        $response = $this->getJson("/api/booking/{$vendor->slug}/slots?date={$date->toDateString()}&guests=2");

        $response->assertOk()
            ->assertJsonStructure(['data' => ['date', 'slots' => [['time', 'time_formatted', 'available']]]]);
    }

    public function test_store_booking_creates_reservation(): void
    {
        $vendor = $this->createVendor(['reservation_slot_interval' => 30, 'reservation_lead_time_hours' => 0]);
        $date   = Carbon::now()->next(Carbon::MONDAY);
        $this->seedWorkingHours($vendor, [1]);

        $response = $this->postJson("/api/booking/{$vendor->slug}", [
            'customer_name'    => 'John Doe',
            'customer_phone'   => '+1 555-0000',
            'guests_count'     => 2,
            'reservation_date' => $date->toDateString(),
            'reservation_time' => '18:00',
            'special_request'  => '',
        ]);

        $response->assertCreated()->assertJsonPath('data.status', 'pending');
        $this->assertDatabaseHas('reservations', [
            'vendor_id'    => $vendor->id,
            'customer_name'=> 'John Doe',
        ]);
    }

    public function test_store_booking_rejects_unavailable_slot(): void
    {
        $vendor = $this->createVendor(['reservation_lead_time_hours' => 0]);
        $date   = Carbon::now()->next(Carbon::MONDAY);

        // No working hours → all closed
        $response = $this->postJson("/api/booking/{$vendor->slug}", [
            'customer_name'    => 'John Doe',
            'customer_phone'   => '+1 555-0000',
            'guests_count'     => 2,
            'reservation_date' => $date->toDateString(),
            'reservation_time' => '18:00',
        ]);

        $response->assertStatus(422);
    }

    public function test_store_booking_auto_confirms_when_enabled(): void
    {
        $vendor = $this->createVendor([
            'reservation_auto_confirm'    => true,
            'reservation_lead_time_hours' => 0,
            'reservation_slot_interval'   => 30,
        ]);
        $date = Carbon::now()->next(Carbon::MONDAY);
        $this->seedWorkingHours($vendor, [1]);

        $response = $this->postJson("/api/booking/{$vendor->slug}", [
            'customer_name'    => 'Auto User',
            'customer_phone'   => '+1 555-1111',
            'guests_count'     => 1,
            'reservation_date' => $date->toDateString(),
            'reservation_time' => '10:00',
        ]);

        $response->assertCreated()->assertJsonPath('data.status', 'confirmed');
    }

    // ── Vendor isolation ───────────────────────────────────────────────────────

    public function test_booking_api_is_isolated_per_vendor(): void
    {
        $vendor1 = $this->createVendor();
        $vendor2 = $this->createVendor();

        $this->seedWorkingHours($vendor1, [1]);
        // No working hours for vendor2

        $date = Carbon::now()->next(Carbon::MONDAY);

        // Vendor1 has slots
        $r1 = $this->getJson("/api/booking/{$vendor1->slug}/slots?date={$date->toDateString()}&guests=1");
        $r1->assertOk();
        $this->assertNotEmpty($r1->json('data.slots'));

        // Vendor2 has no slots
        $r2 = $this->getJson("/api/booking/{$vendor2->slug}/slots?date={$date->toDateString()}&guests=1");
        $r2->assertOk();
        $this->assertEmpty($r2->json('data.slots'));
    }

    // ── Closed dates ───────────────────────────────────────────────────────────

    public function test_closed_dates_includes_exception(): void
    {
        $vendor = $this->createVendor();
        $this->seedWorkingHours($vendor, range(0, 6));

        $closedDate = Carbon::now()->next(Carbon::TUESDAY)->toDateString();

        ReservationException::create([
            'vendor_id'  => $vendor->id,
            'date'       => $closedDate,
            'type'       => 'closed',
            'is_closed'  => true,
            'created_at' => now(),
        ]);

        $year  = substr($closedDate, 0, 4);
        $month = ltrim(substr($closedDate, 5, 2), '0');

        $response = $this->getJson("/api/booking/{$vendor->slug}/closed-dates?year={$year}&month={$month}");

        $response->assertOk();
        $this->assertContains($closedDate, $response->json('data.closed_dates'));
    }
}
