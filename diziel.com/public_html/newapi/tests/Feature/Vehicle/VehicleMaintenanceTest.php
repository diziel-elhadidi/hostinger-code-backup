<?php

use App\Enums\UserType;
use App\Models\Driver;
use App\Models\User;
use App\Models\Vehicle;
use App\Models\VehicleMaintenance;
use Tests\TestCase;

uses(\Illuminate\Foundation\Testing\RefreshDatabase::class);
uses(TestCase::class);

test('tenant admin can list maintenance only for vehicles in their organization', function () {
    $tenantAdmin = User::factory()->create([
        'type' => UserType::TenantAdmin,
        'organization_id' => 1,
    ]);

    $orgDriver = Driver::factory()->create(['organization_id' => 1]);
    $otherOrgDriver = Driver::factory()->create(['organization_id' => 2]);

    $vehicleInOrg = Vehicle::factory()->create(['driver_id' => $orgDriver->id]);
    $vehicleOtherOrg = Vehicle::factory()->create(['driver_id' => $otherOrgDriver->id]);

    VehicleMaintenance::factory()->count(2)->create(['vehicle_id' => $vehicleInOrg->id]);
    VehicleMaintenance::factory()->count(3)->create(['vehicle_id' => $vehicleOtherOrg->id]);

    $response = $this->actingAs($tenantAdmin)
        ->getJson("/api/v1/vehicles/{$vehicleInOrg->id}/maintenance");

    $response->assertSuccessful()
        ->assertJsonStructure([
            'success',
            'message',
            'data' => [
                'data',
            ],
        ]);

    $this->assertCount(2, $response->json('data.data'));

    $this->actingAs($tenantAdmin)
        ->getJson("/api/v1/vehicles/{$vehicleOtherOrg->id}/maintenance")
        ->assertNotFound();
});

test('can create maintenance record for vehicle', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    $payload = [
        'maintenance_type' => 'periodic',
        'title' => 'Oil Change',
        'description' => 'Changed engine oil and filter',
        'parts_changed' => ['oil', 'filter'],
        'cost' => 350.50,
        'odometer_km' => 120000,
        'technician_name' => 'Service Center A',
    ];

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/vehicles/{$vehicle->id}/maintenance", $payload);

    $response->assertCreated()
        ->assertJsonPath('data.title', 'Oil Change')
        ->assertJsonPath('data.vehicle_id', $vehicle->id);

    $this->assertDatabaseHas('vehicle_maintenances', [
        'vehicle_id' => $vehicle->id,
        'title' => 'Oil Change',
    ]);
});

test('maintenance summary returns aggregated data', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $vehicle = Vehicle::factory()->create(['driver_id' => $driver->id]);

    VehicleMaintenance::factory()->create([
        'vehicle_id' => $vehicle->id,
        'performed_at' => now()->subDays(1),
        'cost' => 100,
    ]);

    VehicleMaintenance::factory()->create([
        'vehicle_id' => $vehicle->id,
        'performed_at' => now(),
        'cost' => 200,
    ]);

    $response = $this->actingAs($superAdmin)
        ->getJson("/api/v1/vehicles/{$vehicle->id}/maintenance/summary");

    $response->assertSuccessful()
        ->assertJsonStructure([
            'success',
            'message',
            'data' => [
                'total_cost',
                'total_count',
                'daily',
                'monthly',
                'yearly',
            ],
        ]);

    expect($response->json('data.total_cost'))->toBe(300.0);
    expect($response->json('data.total_count'))->toBe(2);
});

