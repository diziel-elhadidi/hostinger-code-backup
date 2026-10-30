<?php

namespace Tests\Feature;

use App\Models\Reservation;
use App\Models\ReservationStatusLog;
use App\Models\Role;
use App\Models\User;
use App\Models\Vendor;
use App\Services\PermissionRegistryService;
use App\Services\VendorRoleService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ReservationStatusTransitionTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        app(PermissionRegistryService::class)->sync();
    }

    private function createVendorWithOwner(): array
    {
        $planId = DB::table('plans')->where('slug', 'free')->value('id');

        $vendor = Vendor::query()->create([
            'name'                 => 'TestVendor' . uniqid(),
            'slug'                 => 'tv-' . uniqid(),
            'plan_id'              => $planId,
            'timezone'             => 'UTC',
            'currency'             => 'USD',
            'status'               => 'active',
            'is_active'            => true,
            'reservations_enabled' => true,
        ]);

        app(VendorRoleService::class)->provisionDefaults($vendor);

        $user = User::query()->create([
            'vendor_id' => $vendor->id,
            'name'      => 'Owner',
            'email'     => 'owner-' . uniqid() . '@example.com',
            'password'  => Hash::make('password'),
            'is_active' => true,
        ]);

        $ownerRole = Role::query()
            ->where('vendor_id', $vendor->id)
            ->where('name', 'Owner')
            ->firstOrFail();
        $user->roles()->sync([$ownerRole->id]);

        return [$vendor, $user];
    }

    private function makeReservation(Vendor $vendor, string $status = 'pending'): Reservation
    {
        return Reservation::create([
            'vendor_id'        => $vendor->id,
            'reference'        => Reservation::generateReference(),
            'customer_name'    => 'John Doe',
            'customer_phone'   => '+1234567890',
            'guests_count'     => 2,
            'reservation_date' => now()->addDay()->toDateString(),
            'reservation_time' => '19:00:00',
            'status'           => $status,
            'source'           => 'storefront',
        ]);
    }

    // ── Valid transitions ────────────────────────────────────────────────────────

    public function test_pending_can_be_confirmed(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'pending');

        $response = $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'confirmed']);

        $response->assertOk();
        $this->assertDatabaseHas('reservations', ['id' => $res->id, 'status' => 'confirmed']);
    }

    public function test_confirmed_can_be_seated(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'confirmed');

        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'seated'])
            ->assertOk();

        $this->assertDatabaseHas('reservations', ['id' => $res->id, 'status' => 'seated']);
    }

    public function test_seated_can_be_completed(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'seated');

        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'completed'])
            ->assertOk();

        $this->assertDatabaseHas('reservations', ['id' => $res->id, 'status' => 'completed']);
    }

    public function test_pending_can_be_cancelled(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'pending');

        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'cancelled'])
            ->assertOk();

        $this->assertDatabaseHas('reservations', ['id' => $res->id, 'status' => 'cancelled']);
    }

    public function test_confirmed_can_be_no_show(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'confirmed');

        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'no_show'])
            ->assertOk();

        $this->assertDatabaseHas('reservations', ['id' => $res->id, 'status' => 'no_show']);
    }

    // ── Invalid transitions ──────────────────────────────────────────────────────

    public function test_pending_cannot_skip_to_seated(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'pending');

        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'seated'])
            ->assertUnprocessable()
            ->assertJsonPath('allowed', ['confirmed', 'cancelled']);
    }

    public function test_completed_cannot_transition(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'completed');

        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'confirmed'])
            ->assertUnprocessable();
    }

    public function test_cancelled_cannot_transition(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'cancelled');

        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'pending'])
            ->assertUnprocessable();
    }

    public function test_no_show_cannot_transition(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'no_show');

        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'pending'])
            ->assertUnprocessable();
    }

    // ── Timeline logs ────────────────────────────────────────────────────────────

    public function test_status_change_creates_log_entry(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'pending');

        $this->patchJson("/api/reservations/{$res->id}/status", [
            'status' => 'confirmed',
            'notes'  => 'Confirmed via phone',
        ])->assertOk();

        $this->assertDatabaseHas('reservation_status_logs', [
            'reservation_id' => $res->id,
            'from_status'    => 'pending',
            'to_status'      => 'confirmed',
            'changed_by'     => $user->id,
            'notes'          => 'Confirmed via phone',
        ]);
    }

    public function test_show_includes_status_logs(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'pending');

        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'confirmed']);

        $response = $this->getJson("/api/reservations/{$res->id}");

        $response->assertOk()
            ->assertJsonPath('data.status_logs.0.from_status', 'pending')
            ->assertJsonPath('data.status_logs.0.to_status', 'confirmed');
    }

    public function test_multiple_transitions_create_sequential_logs(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $res = $this->makeReservation($vendor, 'pending');

        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'confirmed']);
        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'seated']);
        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'completed']);

        $logs = ReservationStatusLog::where('reservation_id', $res->id)
            ->orderBy('created_at')
            ->get();

        $this->assertCount(3, $logs);
        $this->assertEquals('pending', $logs[0]->from_status);
        $this->assertEquals('confirmed', $logs[0]->to_status);
        $this->assertEquals('confirmed', $logs[1]->from_status);
        $this->assertEquals('seated', $logs[1]->to_status);
        $this->assertEquals('seated', $logs[2]->from_status);
        $this->assertEquals('completed', $logs[2]->to_status);
    }

    // ── Vendor isolation ─────────────────────────────────────────────────────────

    public function test_vendor_cannot_access_other_vendor_reservation(): void
    {
        [$vendor1, $user1] = $this->createVendorWithOwner();
        [$vendor2, $user2] = $this->createVendorWithOwner();

        $res = $this->makeReservation($vendor2, 'pending');

        Sanctum::actingAs($user1);

        $this->getJson("/api/reservations/{$res->id}")->assertNotFound();
        $this->patchJson("/api/reservations/{$res->id}/status", ['status' => 'confirmed'])->assertNotFound();
    }

    // ── Stats endpoint ───────────────────────────────────────────────────────────

    public function test_stats_returns_correct_counts(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $today = now()->toDateString();

        Reservation::create([
            'vendor_id' => $vendor->id, 'reference' => Reservation::generateReference(),
            'customer_name' => 'A', 'customer_phone' => '111', 'guests_count' => 2,
            'reservation_date' => $today, 'reservation_time' => '12:00:00',
            'status' => 'pending', 'source' => 'storefront',
        ]);
        Reservation::create([
            'vendor_id' => $vendor->id, 'reference' => Reservation::generateReference(),
            'customer_name' => 'B', 'customer_phone' => '222', 'guests_count' => 2,
            'reservation_date' => $today, 'reservation_time' => '13:00:00',
            'status' => 'confirmed', 'source' => 'storefront',
        ]);

        $response = $this->getJson('/api/reservations/stats');

        $response->assertOk()
            ->assertJsonPath('data.pending_today', 1)
            ->assertJsonPath('data.confirmed_today', 1)
            ->assertJsonPath('data.total', 2);
    }

    // ── Filters ──────────────────────────────────────────────────────────────────

    public function test_filter_by_status(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        $this->makeReservation($vendor, 'pending');
        $this->makeReservation($vendor, 'confirmed');

        $response = $this->getJson('/api/reservations?status=pending');

        $response->assertOk();
        $data = $response->json('data');
        $this->assertCount(1, $data);
        $this->assertEquals('pending', $data[0]['status']);
    }

    public function test_filter_today_only(): void
    {
        [$vendor, $user] = $this->createVendorWithOwner();
        Sanctum::actingAs($user);

        // Today reservation
        Reservation::create([
            'vendor_id' => $vendor->id, 'reference' => Reservation::generateReference(),
            'customer_name' => 'Today', 'customer_phone' => '111', 'guests_count' => 2,
            'reservation_date' => now()->toDateString(), 'reservation_time' => '12:00:00',
            'status' => 'pending', 'source' => 'storefront',
        ]);
        // Tomorrow reservation
        Reservation::create([
            'vendor_id' => $vendor->id, 'reference' => Reservation::generateReference(),
            'customer_name' => 'Tomorrow', 'customer_phone' => '222', 'guests_count' => 2,
            'reservation_date' => now()->addDay()->toDateString(), 'reservation_time' => '12:00:00',
            'status' => 'pending', 'source' => 'storefront',
        ]);

        $response = $this->getJson('/api/reservations?today=1');

        $response->assertOk();
        $data = $response->json('data');
        $this->assertCount(1, $data);
        $this->assertEquals('Today', $data[0]['customer_name']);
    }

    // ── Permissions ──────────────────────────────────────────────────────────────

    public function test_unauthenticated_cannot_access_reservations(): void
    {
        $this->getJson('/api/reservations')->assertUnauthorized();
    }
}
