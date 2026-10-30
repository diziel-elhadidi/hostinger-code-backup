<?php

namespace Tests\Feature\User;

use App\Enums\Trip\Status;
use App\Models\Trip;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class UserTripManagementTest extends TestCase
{
    use RefreshDatabase;

    /** @test */
    public function user_can_create_trip()
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)
            ->postJson('/api/v1/trips', [
                'pickup_address' => '123 Main St',
                'pickup_lat' => 40.7128,
                'pickup_lng' => -74.0060,
                'destination_address' => '456 Oak Ave',
                'destination_lat' => 40.7589,
                'destination_lng' => -73.9851,
                'vehicle_type' => 'sedan',
                'base_price' => 25.50,
                'scheduled_at' => now()->addDay()->toIso8601String(),
            ]);

        $response->assertStatus(201)
            ->assertJsonStructure([
                'success',
                'message',
                'data' => [
                    'id',
                    'status',
                    'pickup_address',
                    'destination_address',
                ],
            ]);

        $this->assertDatabaseHas('trips', [
            'user_id' => $user->id,
            'pickup_address' => '123 Main St',
            'status' => Status::Pending->value,
        ]);
    }

    /** @test */
    public function user_can_view_their_trips()
    {
        $user = User::factory()->create();
        Trip::factory()->count(3)->create(['user_id' => $user->id]);
        Trip::factory()->count(2)->create(); // Other user's trips

        $response = $this->actingAs($user)
            ->getJson('/api/v1/trips');

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data');
    }

    /** @test */
    public function user_can_view_specific_trip()
    {
        $user = User::factory()->create();
        $trip = Trip::factory()->create(['user_id' => $user->id]);

        $response = $this->actingAs($user)
            ->getJson("/api/v1/trips/{$trip->id}");

        $response->assertStatus(200)
            ->assertJson([
                'data' => [
                    'id' => $trip->id,
                ],
            ]);
    }

    /** @test */
    public function user_can_update_pending_trip()
    {
        $user = User::factory()->create();
        $trip = Trip::factory()->create([
            'user_id' => $user->id,
            'status' => Status::Pending,
        ]);

        $response = $this->actingAs($user)
            ->putJson("/api/v1/trips/{$trip->id}", [
                'pickup_address' => 'Updated Address',
                'pickup_lat' => 40.7128,
                'pickup_lng' => -74.0060,
                'destination_address' => '456 Oak Ave',
                'destination_lat' => 40.7589,
                'destination_lng' => -73.9851,
                'vehicle_type' => 'sedan',
                'base_price' => 30.00,
                'scheduled_at' => now()->addDay()->toIso8601String(),
            ]);

        $response->assertStatus(200);

        $this->assertDatabaseHas('trips', [
            'id' => $trip->id,
            'pickup_address' => 'Updated Address',
        ]);
    }

    /** @test */
    public function user_cannot_update_non_pending_trip()
    {
        $user = User::factory()->create();
        $trip = Trip::factory()->create([
            'user_id' => $user->id,
            'status' => Status::Accepted,
        ]);

        $response = $this->actingAs($user)
            ->putJson("/api/v1/trips/{$trip->id}", [
                'pickup_address' => 'Updated Address',
                'pickup_lat' => 40.7128,
                'pickup_lng' => -74.0060,
                'destination_address' => '456 Oak Ave',
                'destination_lat' => 40.7589,
                'destination_lng' => -73.9851,
                'vehicle_type' => 'sedan',
                'base_price' => 30.00,
                'scheduled_at' => now()->addDay()->toIso8601String(),
            ]);

        $response->assertStatus(403);
    }

    /** @test */
    public function user_can_delete_pending_trip()
    {
        $user = User::factory()->create();
        $trip = Trip::factory()->create([
            'user_id' => $user->id,
            'status' => Status::Pending,
        ]);

        $response = $this->actingAs($user)
            ->deleteJson("/api/v1/trips/{$trip->id}");

        $response->assertStatus(204);

        $this->assertDatabaseMissing('trips', [
            'id' => $trip->id,
        ]);
    }

    /** @test */
    public function user_cannot_delete_non_pending_trip()
    {
        $user = User::factory()->create();
        $trip = Trip::factory()->create([
            'user_id' => $user->id,
            'status' => Status::Started,
        ]);

        $response = $this->actingAs($user)
            ->deleteJson("/api/v1/trips/{$trip->id}");

        $response->assertStatus(403);

        $this->assertDatabaseHas('trips', [
            'id' => $trip->id,
        ]);
    }

    /** @test */
    public function user_can_cancel_trip()
    {
        $user = User::factory()->create();
        $trip = Trip::factory()->create([
            'user_id' => $user->id,
            'status' => Status::Accepted,
        ]);

        $response = $this->actingAs($user)
            ->postJson("/api/v1/trips/{$trip->id}/cancel", [
                'cancellation_reason' => 'Plans changed',
            ]);

        $response->assertStatus(200);

        $this->assertDatabaseHas('trips', [
            'id' => $trip->id,
            'status' => Status::Cancelled->value,
            'cancellation_reason' => 'Plans changed',
        ]);
    }

    /** @test */
    public function trip_creation_validates_required_fields()
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)
            ->postJson('/api/v1/trips', []);

        $response->assertStatus(422)
            ->assertJsonValidationErrors([
                'pickup_address',
                'destination_address',
                'vehicle_type',
                'base_price',
                'scheduled_at',
            ]);
    }

    /** @test */
    public function user_cannot_view_other_users_trip()
    {
        $user1 = User::factory()->create();
        $user2 = User::factory()->create();
        $trip = Trip::factory()->create(['user_id' => $user2->id]);

        $response = $this->actingAs($user1)
            ->getJson("/api/v1/trips/{$trip->id}");

        $response->assertStatus(403);
    }
}
