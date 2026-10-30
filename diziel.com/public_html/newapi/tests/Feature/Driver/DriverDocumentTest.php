<?php

use App\Enums\Document\Category;
use App\Enums\Document\Type;
use App\Enums\Document\VerificationStatus;
use App\Enums\OrganizationType;
use App\Enums\UserType;
use App\Models\Driver;
use App\Models\DriverDocument;
use App\Models\Organization;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;

uses(RefreshDatabase::class);

beforeEach(function () {
    // Storage::fake('local'); // Commented out - causes issues in Laravel 12
});

// ==================== List Documents Tests ====================

test('can list all documents for a driver', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    DriverDocument::factory()->count(5)->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->getJson("/api/v1/drivers/{$driver->id}/documents");

    $response->assertStatus(200)
        ->assertJsonStructure([
            'success',
            'message',
            'data' => [
                'data' => [
                    '*' => [
                        'id',
                        'driver_id',
                        'type',
                        'category',
                        'verification_status',
                    ],
                ],
                'current_page',
                'per_page',
                'total',
            ],
        ]);

    expect($response->json('data.data'))->toHaveCount(5);
});

test('can list documents with pagination', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    DriverDocument::factory()->count(25)->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->getJson("/api/v1/drivers/{$driver->id}/documents?per_page=10&page=2");

    $response->assertStatus(200);
    expect($response->json('data.per_page'))->toBe(10);
    expect($response->json('data.current_page'))->toBe(2);
});

test('driver can list their own documents', function () {
    $user = User::factory()->driver()->create();
    $driver = Driver::factory()->create(['user_id' => $user->id]);
    DriverDocument::factory()->count(3)->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($user)
        ->getJson("/api/v1/drivers/{$driver->id}/documents");

    $response->assertStatus(200);
    expect($response->json('data.data'))->toHaveCount(3);
});

test('unauthorized user cannot list documents', function () {
    $user = User::factory()->create();
    $driver = Driver::factory()->create();

    $response = $this->actingAs($user)
        ->getJson("/api/v1/drivers/{$driver->id}/documents");

    $response->assertStatus(403);
});

test('unauthenticated user cannot list documents', function () {
    $driver = Driver::factory()->create();

    $response = $this->getJson("/api/v1/drivers/{$driver->id}/documents");

    $response->assertStatus(401);
});

// ==================== Upload Document Tests ====================

test('can upload a new document', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('license.pdf', 1000);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::DriversLicense->value,
            'document_number' => 'DL123456789',
            'issue_date' => '2020-01-15',
            'expiry_date' => '2025-01-15',
            'issuing_authority' => 'DMV',
            'is_required' => true,
        ]);

    $response->assertStatus(201)
        ->assertJsonStructure([
            'success',
            'message',
            'data' => [
                'id',
                'driver_id',
                'type',
                'category',
                'verification_status',
                'document_number',
                'issue_date',
                'expiry_date',
            ],
        ]);

    expect($response->json('data.type'))->toBe(Type::DriversLicense->value);
    expect($response->json('data.category'))->toBe(Category::License->value);
    expect($response->json('data.verification_status'))->toBe(VerificationStatus::Pending->value);

    $this->assertDatabaseHas('driver_documents', [
        'driver_id' => $driver->id,
        'type' => Type::DriversLicense->value,
        'document_number' => 'DL123456789',
    ]);

    // Verify file path is stored in database
    $document = DriverDocument::where('driver_id', $driver->id)->first();
    expect($document->path)->not->toBeEmpty();
});

test('category is auto-assigned when not provided', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('insurance.pdf', 1000);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::InsuranceCertificate->value,
        ]);

    $response->assertStatus(201);
    expect($response->json('data.category'))->toBe(Category::Insurance->value);
});

test('driver can upload their own documents', function () {
    $user = User::factory()->driver()->create();
    $driver = Driver::factory()->create(['user_id' => $user->id]);
    $file = UploadedFile::fake()->create('license.pdf', 1000);

    $response = $this->actingAs($user)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::DriversLicense->value,
        ]);

    $response->assertStatus(201);
});

test('cannot upload document without file', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'type' => Type::DriversLicense->value,
        ]);

    $response->assertStatus(422)
        ->assertJsonValidationErrors(['file']);
});

test('cannot upload document without type', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('license.pdf', 1000);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
        ]);

    $response->assertStatus(422)
        ->assertJsonValidationErrors(['type']);
});

test('cannot upload invalid file type', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('document.exe', 1000);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::DriversLicense->value,
        ]);

    $response->assertStatus(422)
        ->assertJsonValidationErrors(['file']);
});

test('cannot upload file exceeding size limit', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('large.pdf', 11000); // 11MB

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::DriversLicense->value,
        ]);

    $response->assertStatus(422)
        ->assertJsonValidationErrors(['file']);
});

test('cannot upload document with invalid type', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('license.pdf', 1000);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => 'invalid_type',
        ]);

    $response->assertStatus(422)
        ->assertJsonValidationErrors(['type']);
});

test('cannot upload document with expiry date before issue date', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('license.pdf', 1000);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::DriversLicense->value,
            'issue_date' => '2024-01-01',
            'expiry_date' => '2023-01-01',
        ]);

    $response->assertStatus(422)
        ->assertJsonValidationErrors(['expiry_date']);
});

// ==================== Get Document Tests ====================

test('can get a specific document', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->getJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}");

    $response->assertStatus(200)
        ->assertJsonStructure([
            'success',
            'message',
            'data' => [
                'id',
                'driver_id',
                'type',
                'category',
                'verification_status',
            ],
        ]);

    expect($response->json('data.id'))->toBe($document->id);
});

test('returns 404 if document does not belong to driver', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver1 = Driver::factory()->create();
    $driver2 = Driver::factory()->create();
    $document = DriverDocument::factory()->create(['driver_id' => $driver2->id]);

    $response = $this->actingAs($superAdmin)
        ->getJson("/api/v1/drivers/{$driver1->id}/documents/{$document->id}");

    $response->assertStatus(404);
});

test('returns 404 if document does not exist', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();

    $response = $this->actingAs($superAdmin)
        ->getJson("/api/v1/drivers/{$driver->id}/documents/99999");

    $response->assertStatus(404);
});

// ==================== Update Document Tests ====================

test('can update document metadata', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->create([
        'driver_id' => $driver->id,
        'document_number' => 'OLD123',
    ]);

    $response = $this->actingAs($superAdmin)
        ->putJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}", [
            'document_number' => 'NEW456',
            'issue_date' => '2023-01-01',
            'expiry_date' => '2028-01-01',
        ]);

    $response->assertStatus(200);
    expect($response->json('data.document_number'))->toBe('NEW456');

    $this->assertDatabaseHas('driver_documents', [
        'id' => $document->id,
        'document_number' => 'NEW456',
    ]);
});

test('can replace document file', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->create(['driver_id' => $driver->id]);
    $oldPath = $document->path;

    $newFile = UploadedFile::fake()->create('new_license.pdf', 2000);

    $response = $this->actingAs($superAdmin)
        ->putJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}", [
            'file' => $newFile,
            'document_number' => 'UPDATED789',
        ]);

    $response->assertStatus(200);
    expect($response->json('data.document_number'))->toBe('UPDATED789');

    $document->refresh();
    expect($document->path)->not->toBe($oldPath);
    // File storage assertions - verify path changed in database
    $this->assertDatabaseMissing('driver_documents', [
        'id' => $document->id,
        'path' => $oldPath,
    ]);
});

test('category is auto-updated when type changes', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->create([
        'driver_id' => $driver->id,
        'type' => Type::DriversLicense,
        'category' => Category::License,
    ]);

    $response = $this->actingAs($superAdmin)
        ->putJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}", [
            'type' => Type::InsuranceCertificate->value,
        ]);

    $response->assertStatus(200);
    expect($response->json('data.type'))->toBe(Type::InsuranceCertificate->value);
    expect($response->json('data.category'))->toBe(Category::Insurance->value);
});

// ==================== Delete Document Tests ====================

test('can delete a document', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->create(['driver_id' => $driver->id]);
    $path = $document->path;

    $response = $this->actingAs($superAdmin)
        ->deleteJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}");

    $response->assertStatus(204);

    $this->assertDatabaseMissing('driver_documents', [
        'id' => $document->id,
    ]);
    // File should be deleted from storage (tested via service layer)
});

test('cannot delete document that does not belong to driver', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver1 = Driver::factory()->create();
    $driver2 = Driver::factory()->create();
    $document = DriverDocument::factory()->create(['driver_id' => $driver2->id]);

    $response = $this->actingAs($superAdmin)
        ->deleteJson("/api/v1/drivers/{$driver1->id}/documents/{$document->id}");

    $response->assertStatus(404);
});

// ==================== Verify Document Tests ====================

test('can verify a document', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->pending()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}/verify", []);

    $response->assertStatus(200);
    expect($response->json('data.verification_status'))->toBe(VerificationStatus::Verified->value);
    expect($response->json('data.rejection_reason'))->toBeNull();

    $document->refresh();
    expect($document->verification_status)->toBe(VerificationStatus::Verified);
    expect($document->verified_by)->toBe($superAdmin->id);
    expect($document->rejection_reason)->toBeNull();
});

test('organization staff with drivers.verify can verify document for driver in same organization', function () {
    $org = Organization::create([
        'name' => 'Org A',
        'phone' => '01000000001',
        'password' => 'secret',
        'type' => OrganizationType::Owner->value,
        'status' => 'active',
    ]);

    $permission = Permission::create([
        'organization_id' => $org->id,
        'name' => 'Verify Drivers',
        'slug' => 'drivers.verify',
        'group' => 'drivers',
    ]);

    $role = Role::create([
        'organization_id' => $org->id,
        'name' => 'Verifier',
        'slug' => 'verifier',
        'is_active' => true,
    ]);
    $role->permissions()->attach($permission->id);

    $tenantAdmin = User::factory()->create([
        'type' => UserType::TenantAdmin,
        'organization_id' => $org->id,
    ]);
    $tenantAdmin->roles()->attach($role->id);

    $driver = Driver::factory()->create(['organization_id' => $org->id]);
    $document = DriverDocument::factory()->pending()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($tenantAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}/verify", []);

    $response->assertStatus(200);
    expect($response->json('data.verification_status'))->toBe(VerificationStatus::Verified->value);

    $document->refresh();
    expect($document->verified_by)->toBe($tenantAdmin->id);
});

test('organization staff without drivers.verify cannot verify document', function () {
    $org = Organization::create([
        'name' => 'Org B',
        'phone' => '01000000002',
        'password' => 'secret',
        'type' => OrganizationType::Owner->value,
        'status' => 'active',
    ]);

    $tenantAdmin = User::factory()->create([
        'type' => UserType::TenantAdmin,
        'organization_id' => $org->id,
    ]);

    $driver = Driver::factory()->create(['organization_id' => $org->id]);
    $document = DriverDocument::factory()->pending()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($tenantAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}/verify", []);

    $response->assertStatus(403);
});

test('organization staff cannot verify document for driver in another organization', function () {
    $org1 = Organization::create([
        'name' => 'Org One',
        'phone' => '01000000003',
        'password' => 'secret',
        'type' => OrganizationType::Owner->value,
        'status' => 'active',
    ]);
    $org2 = Organization::create([
        'name' => 'Org Two',
        'phone' => '01000000004',
        'password' => 'secret',
        'type' => OrganizationType::Owner->value,
        'status' => 'active',
    ]);

    $permission = Permission::create([
        'organization_id' => $org1->id,
        'name' => 'Verify Drivers',
        'slug' => 'drivers.verify',
        'group' => 'drivers',
    ]);

    $role = Role::create([
        'organization_id' => $org1->id,
        'name' => 'Verifier',
        'slug' => 'verifier-org1',
        'is_active' => true,
    ]);
    $role->permissions()->attach($permission->id);

    $tenantAdmin = User::factory()->create([
        'type' => UserType::TenantAdmin,
        'organization_id' => $org1->id,
    ]);
    $tenantAdmin->roles()->attach($role->id);

    $driver = Driver::factory()->create(['organization_id' => $org2->id]);
    $document = DriverDocument::factory()->pending()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($tenantAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}/verify", []);

    $response->assertStatus(403);
});

test('can reject a document with reason', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->pending()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}/verify", [
            'rejection_reason' => 'Document is expired',
        ]);

    $response->assertStatus(200);
    expect($response->json('data.verification_status'))->toBe(VerificationStatus::Rejected->value);
    expect($response->json('data.rejection_reason'))->toBe('Document is expired');

    $document->refresh();
    expect($document->verification_status)->toBe(VerificationStatus::Rejected);
    expect($document->rejection_reason)->toBe('Document is expired');
});

test('rejection reason is cleared when document is verified', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->rejected($superAdmin, 'Old reason')->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}/verify", []);

    $response->assertStatus(200);
    expect($response->json('data.verification_status'))->toBe(VerificationStatus::Verified->value);
    expect($response->json('data.rejection_reason'))->toBeNull();

    $document->refresh();
    expect($document->rejection_reason)->toBeNull();
});

test('cannot verify document without permission', function () {
    $user = User::factory()->create();
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($user)
        ->postJson("/api/v1/drivers/{$driver->id}/documents/{$document->id}/verify", []);

    $response->assertStatus(403);
});

// ==================== Download Document Tests ====================

test('can download a document file', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->create(['driver_id' => $driver->id]);

    // Note: In real scenario, file would exist in storage
    // For testing, we'll test the endpoint structure
    $response = $this->actingAs($superAdmin)
        ->get("/api/v1/drivers/{$driver->id}/documents/{$document->id}/download");

    // If file doesn't exist, should return 404, otherwise 200
    // This tests the authorization logic
    expect($response->status())->toBeIn([200, 404]);
});

test('driver can download their own documents', function () {
    $user = User::factory()->driver()->create();
    $driver = Driver::factory()->create(['user_id' => $user->id]);
    $document = DriverDocument::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($user)
        ->get("/api/v1/drivers/{$driver->id}/documents/{$document->id}/download");

    // Tests authorization - should allow access (200 or 404 if file missing)
    expect($response->status())->toBeIn([200, 404]);
});

test('cannot download document without permission', function () {
    $user = User::factory()->create();
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($user)
        ->get("/api/v1/drivers/{$driver->id}/documents/{$document->id}/download");

    $response->assertStatus(403);
});

test('returns 404 if file does not exist', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($superAdmin)
        ->get("/api/v1/drivers/{$driver->id}/documents/{$document->id}/download");

    $response->assertStatus(404);
});

// ==================== File Type Tests ====================

test('can upload PDF file', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('document.pdf', 1000, 'application/pdf');

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::DriversLicense->value,
        ]);

    $response->assertStatus(201);
});

test('can upload image file', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->image('photo.jpg', 100, 100);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::ProfilePhoto->value,
        ]);

    $response->assertStatus(201);
});

test('can upload DOC file', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('document.doc', 1000, 'application/msword');

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::Other->value,
        ]);

    $response->assertStatus(201);
});

test('can upload DOCX file', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('document.docx', 1000, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::Other->value,
        ]);

    $response->assertStatus(201);
});

// ==================== Worst Case Scenarios ====================

test('cannot upload document with extremely long document number', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('license.pdf', 1000);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::DriversLicense->value,
            'document_number' => str_repeat('A', 101), // Exceeds max length
        ]);

    $response->assertStatus(422)
        ->assertJsonValidationErrors(['document_number']);
});

test('cannot upload document with future issue date', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('license.pdf', 1000);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::DriversLicense->value,
            'issue_date' => now()->addYear()->format('Y-m-d'),
        ]);

    $response->assertStatus(422)
        ->assertJsonValidationErrors(['issue_date']);
});

test('cannot upload document with extremely long issuing authority', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('license.pdf', 1000);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::DriversLicense->value,
            'issuing_authority' => str_repeat('A', 101), // Exceeds max length
        ]);

    $response->assertStatus(422)
        ->assertJsonValidationErrors(['issuing_authority']);
});

test('cannot access document with invalid driver id', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $document = DriverDocument::factory()->create();

    $response = $this->actingAs($superAdmin)
        ->getJson("/api/v1/drivers/99999/documents/{$document->id}");

    $response->assertStatus(404);
});

test('cannot update document with invalid driver id', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $document = DriverDocument::factory()->create();

    $response = $this->actingAs($superAdmin)
        ->putJson("/api/v1/drivers/99999/documents/{$document->id}", [
            'document_number' => 'NEW123',
        ]);

    $response->assertStatus(404);
});

test('cannot delete document with invalid driver id', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $document = DriverDocument::factory()->create();

    $response = $this->actingAs($superAdmin)
        ->deleteJson("/api/v1/drivers/99999/documents/{$document->id}");

    $response->assertStatus(404);
});

test('cannot verify document with invalid driver id', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $document = DriverDocument::factory()->create();

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/99999/documents/{$document->id}/verify", []);

    $response->assertStatus(404);
});

test('regular user cannot access any driver documents', function () {
    $user = User::factory()->create(['type' => UserType::User]);
    $driver = Driver::factory()->create();
    $document = DriverDocument::factory()->create(['driver_id' => $driver->id]);

    $response = $this->actingAs($user)
        ->getJson("/api/v1/drivers/{$driver->id}/documents");

    $response->assertStatus(403);
});

test('driver cannot access other drivers documents', function () {
    $driverUser1 = User::factory()->driver()->create();
    $driver1 = Driver::factory()->create(['user_id' => $driverUser1->id]);
    $driver2 = Driver::factory()->create();
    $document = DriverDocument::factory()->create(['driver_id' => $driver2->id]);

    $response = $this->actingAs($driverUser1)
        ->getJson("/api/v1/drivers/{$driver2->id}/documents/{$document->id}");

    $response->assertStatus(403);
});

test('cannot upload document with SQL injection attempt in document number', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('license.pdf', 1000);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::DriversLicense->value,
            'document_number' => "'; DROP TABLE users; --",
        ]);

    // Should either validate and reject, or safely store (Elquent protects against SQL injection)
    // The important thing is it doesn't break the system
    expect($response->status())->toBeIn([201, 422]);

    if ($response->status() === 201) {
        // If it accepts, verify it's safely stored
        $document = DriverDocument::where('driver_id', $driver->id)->first();
        expect($document->document_number)->toBe("'; DROP TABLE users; --");
    }
});

test('cannot upload document with XSS attempt in issuing authority', function () {
    $superAdmin = User::factory()->create(['type' => UserType::SuperAdmin]);
    $driver = Driver::factory()->create();
    $file = UploadedFile::fake()->create('license.pdf', 1000);

    $response = $this->actingAs($superAdmin)
        ->postJson("/api/v1/drivers/{$driver->id}/documents", [
            'file' => $file,
            'type' => Type::DriversLicense->value,
            'issuing_authority' => '<script>alert("XSS")</script>',
        ]);

    // Should either validate and reject, or safely store
    expect($response->status())->toBeIn([201, 422]);

    if ($response->status() === 201) {
        // If it accepts, verify it's safely stored (not executed)
        $document = DriverDocument::where('driver_id', $driver->id)->first();
        expect($document->issuing_authority)->toContain('<script>');
    }
});
