<?php

use App\Enums\UserType;
use App\Enums\Vehicle\Status;
use App\Enums\Vehicle\VerificationStatus;
use App\Enums\VehicleType;
use App\Models\Driver;
use App\Models\User;
use App\Models\Vehicle;
use Tests\TestCase;

uses(\Illuminate\Foundation\Testing\RefreshDatabase::class);
uses(TestCase::class);

// ==================== List Vehicles Tests ====================

test('super admin can list all vehicles', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    Vehicle::factory()->count(5)->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->getJson('/api/v1/vehicles');

    $response->assertSuccessful()
        ->assertJsonStructure([
            'success',
            'message',
            'data' => [
                'data' => [
                    '*' => [
                        'id',
                        'driver_id',
                        'make',
                        'model',
                        'year',
                        'license_plate',
                        'status',
                        'verification_status',
                    ],
                ],
                'current_page',
                'per_page',
            ],
        ]);
});

test('driver can list their own vehicles', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    Vehicle::factory()->count(3)->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->getJson("/api/v1/drivers/{$driver->id}/vehicles");

    $response->assertSuccessful()
        ->assertJsonCount(3, 'data.data');
});

test('driver cannot list other drivers vehicles', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $otherDriver = Driver::factory()->create();
    Vehicle::factory()->count(3)->create(['driver_id' => $otherDriver->id]);

    $response = $this->actingAs($driverUser)
        ->getJson("/api/v1/drivers/{$otherDriver->id}/vehicles");

    $response->assertForbidden();
});

test('unauthenticated user cannot list vehicles', function () {
    $response = $this->getJson('/api/v1/vehicles');

    $response->assertUnauthorized();
});

// ==================== Create Vehicle Tests ====================

test('driver can create their own vehicle', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'ABC-1234',
        'vehicle_type' => VehicleType::Sedan->value,
        'color' => 'Blue',
        'transmission' => 'automatic',
        'doors' => 4,
        'seats' => 5,
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertCreated()
        ->assertJsonStructure([
            'success',
            'message',
            'data' => [
                'id',
                'driver_id',
                'make',
                'model',
                'year',
                'license_plate',
            ],
        ]);

    $this->assertDatabaseHas('vehicles', [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'license_plate' => 'ABC-1234',
    ]);
});

test('super admin can create vehicle for any driver', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Honda',
        'model' => 'Accord',
        'year' => 2021,
        'license_plate' => 'XYZ-5678',
        'vehicle_type' => VehicleType::Sedan->value,
    ];

    $response = $this->actingAs($superAdmin)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertCreated();
    $this->assertDatabaseHas('vehicles', [
        'driver_id' => $driver->id,
        'make' => 'Honda',
        'license_plate' => 'XYZ-5678',
    ]);
});

test('driver cannot create vehicle for another driver', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $otherDriver = Driver::factory()->create();

    $vehicleData = [
        'driver_id' => $otherDriver->id,
        'make' => 'Ford',
        'model' => 'F-150',
        'year' => 2022,
        'license_plate' => 'DEF-9012',
        'vehicle_type' => 'truck',
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertForbidden();
});

test('vehicle creation requires valid data', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', []);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['driver_id', 'make', 'model', 'year', 'license_plate', 'vehicle_type']);
});

test('vehicle license plate must be unique', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    Vehicle::factory()->create(['license_plate' => 'DUPLICATE-123']);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'DUPLICATE-123',
        'vehicle_type' => VehicleType::Sedan->value,
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['license_plate']);
});

// ==================== Get Vehicle Tests ====================

test('driver can view their own vehicle', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->getJson("/api/v1/vehicles/{$vehicle->id}");

    $response->assertSuccessful()
        ->assertJsonPath('data.id', $vehicle->id)
        ->assertJsonPath('data.driver_id', $driver->id);
});

test('super admin can view any vehicle', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->getJson("/api/v1/vehicles/{$vehicle->id}");

    $response->assertSuccessful()
        ->assertJsonPath('data.id', $vehicle->id);
});

test('driver cannot view other drivers vehicle', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $otherDriver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $otherDriver->id]);

    $response = $this->actingAs($driverUser)
        ->getJson("/api/v1/vehicles/{$vehicle->id}");

    $response->assertForbidden();
});

test('returns 404 for non-existent vehicle', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);

    $response = $this->actingAs($superAdmin)
        ->getJson('/api/v1/vehicles/99999');

    $response->assertNotFound();
});

// ==================== Update Vehicle Tests ====================

test('driver can update their own vehicle', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $updateData = [
        'make' => 'Updated Make',
        'model' => 'Updated Model',
        'color' => 'Red',
    ];

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", $updateData);

    $response->assertSuccessful()
        ->assertJsonPath('data.make', 'Updated Make')
        ->assertJsonPath('data.model', 'Updated Model')
        ->assertJsonPath('data.color', 'Red');

    $this->assertDatabaseHas('vehicles', [
        'id' => $vehicle->id,
        'make' => 'Updated Make',
        'model' => 'Updated Model',
        'color' => 'Red',
    ]);
});

test('super admin can update any vehicle', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $updateData = [
        'status' => Status::Active->value,
    ];

    $response = $this->actingAs($superAdmin)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", $updateData);

    $response->assertSuccessful();
    $this->assertDatabaseHas('vehicles', [
        'id' => $vehicle->id,
        'status' => Status::Active->value,
    ]);
});

test('driver cannot update other drivers vehicle', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $otherDriver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $otherDriver->id]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", ['make' => 'Hacked']);

    $response->assertForbidden();
});

// ==================== Delete Vehicle Tests ====================

test('driver can delete their own vehicle', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->deleteJson("/api/v1/vehicles/{$vehicle->id}");

    $response->assertSuccessful();
    $this->assertDatabaseMissing('vehicles', ['id' => $vehicle->id]);
});

test('super admin can delete any vehicle', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->deleteJson("/api/v1/vehicles/{$vehicle->id}");

    $response->assertSuccessful();
    $this->assertDatabaseMissing('vehicles', ['id' => $vehicle->id]);
});

test('driver cannot delete other drivers vehicle', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $otherDriver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $otherDriver->id]);

    $response = $this->actingAs($driverUser)
        ->deleteJson("/api/v1/vehicles/{$vehicle->id}");

    $response->assertForbidden();
    $this->assertDatabaseHas('vehicles', ['id' => $vehicle->id]);
});

// ==================== Verify Vehicle Tests ====================

test('super admin can verify vehicle', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create([
        'driver_id' => $driver->id,
        'verification_status' => VerificationStatus::Pending->value,
    ]);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/vehicles/{$vehicle->id}/verify", [
            'action' => 'verify',
        ]);

    $response->assertSuccessful();
    $this->assertDatabaseHas('vehicles', [
        'id' => $vehicle->id,
        'verification_status' => VerificationStatus::Verified->value,
        'verified_by' => $superAdmin->id,
    ]);
});

test('super admin can reject vehicle', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create([
        'driver_id' => $driver->id,
        'verification_status' => VerificationStatus::Pending->value,
    ]);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/vehicles/{$vehicle->id}/verify", [
            'action' => 'reject',
            'notes' => 'Vehicle does not meet requirements',
        ]);

    $response->assertSuccessful();
    $this->assertDatabaseHas('vehicles', [
        'id' => $vehicle->id,
        'verification_status' => VerificationStatus::Rejected->value,
        'verification_notes' => 'Vehicle does not meet requirements',
    ]);
});

test('driver cannot verify vehicle', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->postJson("/api/v1/vehicles/{$vehicle->id}/verify", [
            'action' => 'verify',
        ]);

    $response->assertForbidden();
});

// ==================== Set Primary Vehicle Tests ====================

test('driver can set their vehicle as primary', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle1 = Vehicle::factory()->create([
        'driver_id' => $driver->id,
        'is_primary' => true,
    ]);
    $vehicle2 = Vehicle::factory()->create([
        'driver_id' => $driver->id,
        'is_primary' => false,
    ]);

    $response = $this->actingAs($driverUser)
        ->postJson("/api/v1/vehicles/{$vehicle2->id}/set-primary");

    $response->assertSuccessful();
    $this->assertDatabaseHas('vehicles', [
        'id' => $vehicle1->id,
        'is_primary' => false,
    ]);
    $this->assertDatabaseHas('vehicles', [
        'id' => $vehicle2->id,
        'is_primary' => true,
    ]);
});

test('driver cannot set other drivers vehicle as primary', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $otherDriver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $otherDriver->id]);

    $response = $this->actingAs($driverUser)
        ->postJson("/api/v1/vehicles/{$vehicle->id}/set-primary");

    $response->assertForbidden();
});

// ==================== Vehicle Status Tests ====================

test('vehicle can be created with different statuses', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'STATUS-123',
        'vehicle_type' => VehicleType::Sedan->value,
        'status' => Status::Active->value,
    ];

    $response = $this->actingAs($superAdmin)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertCreated();
    $this->assertDatabaseHas('vehicles', [
        'license_plate' => 'STATUS-123',
        'status' => Status::Active->value,
    ]);
});

// ==================== Worst Case Scenarios ====================

test('cannot create vehicle with invalid driver id', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);

    $vehicleData = [
        'driver_id' => 99999,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'INVALID-123',
        'vehicle_type' => VehicleType::Sedan->value,
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['driver_id']);
});

test('cannot create vehicle with year in future', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => date('Y') + 2,
        'license_plate' => 'FUTURE-123',
        'vehicle_type' => VehicleType::Sedan->value,
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['year']);
});

test('cannot create vehicle with extremely long make', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => str_repeat('A', 101),
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'LONG-123',
        'vehicle_type' => VehicleType::Sedan->value,
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['make']);
});

test('cannot create vehicle with invalid VIN length', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'VIN-123',
        'vehicle_type' => VehicleType::Sedan->value,
        'vin' => '12345', // Invalid length (must be 17)
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['vin']);
});

test('cannot create vehicle with invalid transmission type', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'TRANS-123',
        'vehicle_type' => VehicleType::Sedan->value,
        'transmission' => 'invalid_transmission',
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['transmission']);
});

test('cannot create vehicle with negative year', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => -100,
        'license_plate' => 'NEG-123',
        'vehicle_type' => VehicleType::Sedan->value,
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['year']);
});

test('cannot create vehicle with invalid doors count', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'DOORS-123',
        'vehicle_type' => VehicleType::Sedan->value,
        'doors' => 10, // Exceeds max
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['doors']);
});

test('cannot create vehicle with invalid seats count', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'SEATS-123',
        'vehicle_type' => VehicleType::Sedan->value,
        'seats' => 25, // Exceeds max
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['seats']);
});

test('cannot update vehicle with SQL injection attempt', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", [
            'make' => "'; DROP TABLE vehicles; --",
        ]);

    // Should either validate and reject, or safely store
    expect($response->status())->toBeIn([200, 422]);

    if ($response->status() === 200) {
        // If it accepts, verify it's safely stored
        $vehicle->refresh();
        expect($vehicle->make)->toBe("'; DROP TABLE vehicles; --");
        // Verify table still exists
        $this->assertDatabaseHas('vehicles', ['id' => $vehicle->id]);
    }
});

test('cannot update vehicle with XSS attempt', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", [
            'color' => '<script>alert("XSS")</script>',
        ]);

    // Should either validate and reject, or safely store
    expect($response->status())->toBeIn([200, 422]);

    if ($response->status() === 200) {
        // If it accepts, verify it's safely stored (not executed)
        $vehicle->refresh();
        expect($vehicle->color)->toContain('<script>');
    }
});

test('regular user cannot access any vehicle endpoints', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    // Try to list
    $response = $this->actingAs($user)
        ->getJson('/api/v1/vehicles');
    $response->assertForbidden();

    // Try to view
    $response = $this->actingAs($user)
        ->getJson("/api/v1/vehicles/{$vehicle->id}");
    $response->assertForbidden();

    // Try to create
    $response = $this->actingAs($user)
        ->postJson('/api/v1/vehicles', []);
    $response->assertForbidden();

    // Try to update
    $response = $this->actingAs($user)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", []);
    $response->assertForbidden();

    // Try to delete
    $response = $this->actingAs($user)
        ->deleteJson("/api/v1/vehicles/{$vehicle->id}");
    $response->assertForbidden();
});

test('cannot verify vehicle with invalid action', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/vehicles/{$vehicle->id}/verify", [
            'action' => 'invalid_action',
        ]);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['action']);
});

test('cannot set primary vehicle with invalid vehicle id', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles/99999/set-primary');

    $response->assertNotFound();
});

test('cannot access vehicle with invalid route parameter', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);

    $response = $this->actingAs($superAdmin)
        ->getJson('/api/v1/vehicles/invalid-id');

    $response->assertStatus(404);
});

test('cannot create vehicle with duplicate VIN', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    Vehicle::factory()->create(['vin' => '1HGBH41JXMN109186']);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'VIN-DUP-123',
        'vehicle_type' => VehicleType::Sedan->value,
        'vin' => '1HGBH41JXMN109186',
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['vin']);
});

test('cannot update vehicle with expired registration date', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", [
            'registration_expiry' => now()->subDay()->format('Y-m-d'),
        ]);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['registration_expiry']);
});

test('cannot update vehicle with expired insurance date', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", [
            'insurance_expiry' => now()->subDay()->format('Y-m-d'),
        ]);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['insurance_expiry']);
});

test('cannot update vehicle with invalid condition rating', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", [
            'condition_rating' => 10, // Exceeds max of 5
        ]);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['condition_rating']);
});

test('cannot update vehicle with negative mileage', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", [
            'mileage' => -100,
        ]);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['mileage']);
});

test('cannot create vehicle with year before 1900', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 1800,
        'license_plate' => 'OLD-123',
        'vehicle_type' => VehicleType::Sedan->value,
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['year']);
});

test('cannot update vehicle with maintenance date after next maintenance due', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", [
            'last_maintenance_date' => now()->addMonth()->format('Y-m-d'),
            'next_maintenance_due' => now()->format('Y-m-d'),
        ]);

    // Should validate that next_maintenance_due is after last_maintenance_date
    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['next_maintenance_due']);
});

test('cannot access vehicle with extremely large id', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);

    $response = $this->actingAs($superAdmin)
        ->getJson('/api/v1/vehicles/999999999999999999999');

    $response->assertNotFound();
});

test('cannot create vehicle with empty required fields', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => '',
        'model' => '',
        'year' => null,
        'license_plate' => '',
        'vehicle_type' => '',
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['make', 'model', 'year', 'license_plate', 'vehicle_type']);
});

test('cannot update vehicle with null required fields', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($driverUser)
        ->putJson("/api/v1/vehicles/{$vehicle->id}", [
            'make' => null,
            'model' => null,
        ]);

    // Should validate that make and model are required when updating
    $response->assertUnprocessable();
});

test('cannot verify vehicle without action parameter', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/vehicles/{$vehicle->id}/verify", []);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['action']);
});

test('driver cannot access vehicles list endpoint (superAdmin only)', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $response = $this->actingAs($driverUser)
        ->getJson('/api/v1/vehicles');

    $response->assertForbidden();
});

test('cannot create vehicle with invalid status enum', function () {
    $driverUser = User::factory()->create(['type' => UserType::Driver]);
    $driver = Driver::factory()->create(['user_id' => $driverUser->id]);

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'STATUS-123',
        'vehicle_type' => VehicleType::Sedan->value,
        'status' => 'invalid_status',
    ];

    $response = $this->actingAs($driverUser)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['status']);
});

test('cannot create vehicle with invalid verification status enum', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();

    $vehicleData = [
        'driver_id' => $driver->id,
        'make' => 'Toyota',
        'model' => 'Camry',
        'year' => 2020,
        'license_plate' => 'VERIFY-123',
        'vehicle_type' => VehicleType::Sedan->value,
        'verification_status' => 'invalid_verification_status',
    ];

    $response = $this->actingAs($superAdmin)
        ->postJson('/api/v1/vehicles', $vehicleData);

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['verification_status']);
});
