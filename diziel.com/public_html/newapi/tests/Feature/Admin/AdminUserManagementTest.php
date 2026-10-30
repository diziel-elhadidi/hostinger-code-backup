<?php

namespace Tests\Feature\Admin;

use App\Enums\UserType;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminUserManagementTest extends TestCase
{
    use RefreshDatabase;

    /** @test */
    public function super_admin_can_list_all_users()
    {
        $admin = User::factory()->superAdmin()->create();

        User::factory()->count(5)->create();

        $response = $this->actingAs($admin)
            ->getJson('/api/v1/users');

        $response->assertStatus(200)
            ->assertJsonStructure([
                'data' => [
                    '*' => [
                        'id',
                        'name',
                        'email',
                    ],
                ],
            ]);
    }

    /** @test */
    public function super_admin_can_create_user()
    {
        $admin = User::factory()->superAdmin()->create();

        $response = $this->actingAs($admin)
            ->postJson('/api/v1/users', [
                'name' => 'New User',
                'email' => 'newuser@example.com',
                'password' => 'password123',
                'password_confirmation' => 'password123',
                'type' => 'user',
                'phone' => '+1234567890',
            ]);

        $response->assertStatus(201);

        $this->assertDatabaseHas('users', [
            'email' => 'newuser@example.com',
        ]);
    }

    /** @test */
    public function super_admin_can_update_user()
    {
        $admin = User::factory()->superAdmin()->create();

        $user = User::factory()->create(['name' => 'Old Name']);

        $response = $this->actingAs($admin)
            ->putJson("/api/v1/users/{$user->id}", [
                'name' => 'Updated Name',
                'email' => $user->email,
            ]);

        $response->assertStatus(200);

        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'name' => 'Updated Name',
        ]);
    }

    /** @test */
    public function super_admin_can_delete_user()
    {
        $admin = User::factory()->superAdmin()->create();

        $user = User::factory()->create();

        $response = $this->actingAs($admin)
            ->deleteJson("/api/v1/users/{$user->id}");

        $response->assertStatus(204);

        $this->assertDatabaseMissing('users', [
            'id' => $user->id,
        ]);
    }

    /** @test */
    public function regular_user_cannot_access_user_management()
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)
            ->getJson('/api/v1/users');

        $response->assertStatus(403);
    }

    /** @test */
    public function super_admin_cannot_delete_themselves()
    {
        $admin = User::factory()->superAdmin()->create();

        $response = $this->actingAs($admin)
            ->deleteJson("/api/v1/users/{$admin->id}");

        $response->assertStatus(422);

        $this->assertDatabaseHas('users', [
            'id' => $admin->id,
        ]);
    }

    /** @test */
    public function super_admin_can_view_user_details()
    {
        $admin = User::factory()->superAdmin()->create();

        $user = User::factory()->create();

        $response = $this->actingAs($admin)
            ->getJson("/api/v1/users/{$user->id}");

        $response->assertStatus(200)
            ->assertJson([
                'data' => [
                    'id' => $user->id,
                    'email' => $user->email,
                ],
            ]);
    }
}
