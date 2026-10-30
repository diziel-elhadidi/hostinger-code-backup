<?php

namespace Tests\Feature;

use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Models\Vendor;
use App\Services\PermissionRegistryService;
use App\Services\VendorRoleService;
use App\Support\PermissionCatalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RbacRolesAndPermissionsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        // Ensure the catalog is synced into the test DB.
        app(PermissionRegistryService::class)->sync();
    }

    /**
     * Create a vendor + an Owner user in one shot.
     *
     * @return array{0: Vendor, 1: User}
     */
    private function createVendorWithOwner(?string $namePrefix = null): array
    {
        $planId = DB::table('plans')->where('slug', 'free')->value('id');

        $vendor = Vendor::query()->create([
            'name'      => ($namePrefix ?? 'V').uniqid(),
            'slug'      => 'v-'.uniqid(),
            'plan_id'   => $planId,
            'timezone'  => 'UTC',
            'currency'  => 'USD',
            'status'    => 'active',
            'is_active' => true,
        ]);

        // Provision default roles for this vendor (Owner, Manager, Cashier, Inventory Manager, Store Manager).
        app(VendorRoleService::class)->provisionDefaults($vendor);

        $user = User::query()->create([
            'vendor_id' => $vendor->id,
            'name'      => 'Owner',
            'email'     => 'owner-'.uniqid().'@example.com',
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

    private function createUserWithRole(Vendor $vendor, string $roleName): User
    {
        $role = Role::query()
            ->where('vendor_id', $vendor->id)
            ->where('name', $roleName)
            ->firstOrFail();

        $user = User::query()->create([
            'vendor_id' => $vendor->id,
            'name'      => $roleName.' User',
            'email'     => strtolower(str_replace(' ', '', $roleName)).'-'.uniqid().'@example.com',
            'password'  => Hash::make('password'),
            'is_active' => true,
        ]);
        $user->roles()->sync([$role->id]);

        return $user;
    }

    // ── Catalog & registry ───────────────────────────────────────────────────

    public function test_catalog_synced_into_database(): void
    {
        $this->assertNotEmpty(PermissionCatalog::vendorKeys());
        $count = Permission::query()->where('is_legacy', false)->count();
        $this->assertGreaterThanOrEqual(20, $count);

        // A representative key from each major module is present.
        foreach (['products.view', 'orders.refund', 'roles.manage', 'inventory.adjust', 'reports.view'] as $key) {
            $this->assertTrue(
                Permission::query()->where('name', $key)->exists(),
                "Missing permission [$key]"
            );
        }
    }

    public function test_permissions_endpoint_returns_grouped_modules(): void
    {
        [, $owner] = $this->createVendorWithOwner();
        Sanctum::actingAs($owner);

        $response = $this->getJson('/api/permissions')->assertOk();
        $data = $response->json('data');

        $this->assertArrayHasKey('modules', $data);
        $this->assertNotEmpty($data['modules']);

        $first = $data['modules'][0];
        $this->assertArrayHasKey('key', $first);
        $this->assertArrayHasKey('label', $first);
        $this->assertArrayHasKey('permissions', $first);
    }

    // ── Provisioning & Owner protection ──────────────────────────────────────

    public function test_provision_creates_all_default_roles(): void
    {
        [$vendor] = $this->createVendorWithOwner();

        $names = Role::query()
            ->where('vendor_id', $vendor->id)
            ->pluck('name')
            ->all();

        foreach (['Owner', 'Manager', 'Cashier', 'Inventory Manager', 'Store Manager'] as $expected) {
            $this->assertContains($expected, $names);
        }
    }

    public function test_owner_role_has_every_vendor_permission(): void
    {
        [$vendor, $owner] = $this->createVendorWithOwner();

        $ownerRole = Role::query()
            ->where('vendor_id', $vendor->id)
            ->where('name', 'Owner')
            ->with('permissions')
            ->firstOrFail();

        $vendorKeys = PermissionCatalog::vendorKeys();
        $assigned   = $ownerRole->permissions->pluck('name')->all();

        foreach ($vendorKeys as $key) {
            $this->assertContains($key, $assigned, "Owner missing $key");
        }

        // Owner user resolves true for any random permission.
        $this->assertTrue($owner->fresh()->hasPermission('roles.manage'));
        $this->assertTrue($owner->fresh()->hasPermission('orders.refund'));
        $this->assertTrue($owner->fresh()->hasPermission('inventory.transfer'));
    }

    public function test_owner_role_cannot_be_updated(): void
    {
        [$vendor, $owner] = $this->createVendorWithOwner();
        Sanctum::actingAs($owner);

        $ownerRole = Role::query()->where('vendor_id', $vendor->id)->where('name', 'Owner')->firstOrFail();

        $this->putJson("/api/roles/{$ownerRole->id}", [
            'name'        => 'Owner Renamed',
            'permissions' => ['products.view'],
        ])
            ->assertStatus(422)
            ->assertJsonPath('code', 'role_protected');

        $this->assertSame('Owner', $ownerRole->fresh()->name);
    }

    public function test_owner_role_cannot_be_deleted(): void
    {
        [$vendor, $owner] = $this->createVendorWithOwner();
        Sanctum::actingAs($owner);

        $ownerRole = Role::query()->where('vendor_id', $vendor->id)->where('name', 'Owner')->firstOrFail();

        $this->deleteJson("/api/roles/{$ownerRole->id}")
            ->assertStatus(422)
            ->assertJsonPath('code', 'role_protected');

        $this->assertNotNull($ownerRole->fresh());
    }

    public function test_cannot_create_role_named_owner(): void
    {
        [, $owner] = $this->createVendorWithOwner();
        Sanctum::actingAs($owner);

        $this->postJson('/api/roles', [
            'name'        => 'Owner',
            'permissions' => [],
        ])->assertStatus(422);
    }

    // ── Role CRUD ────────────────────────────────────────────────────────────

    public function test_owner_can_create_custom_role_with_granular_permissions(): void
    {
        [$vendor, $owner] = $this->createVendorWithOwner();
        Sanctum::actingAs($owner);

        $payload = [
            'name'        => 'Shift Lead',
            'description' => 'Weekend shift supervisor',
            'permissions' => ['orders.view', 'orders.create', 'products.view'],
        ];

        $response = $this->postJson('/api/roles', $payload)->assertCreated();

        $roleId = $response->json('data.id');
        $this->assertNotNull($roleId);

        $role = Role::query()->findOrFail($roleId);
        $this->assertSame($vendor->id, $role->vendor_id);
        $this->assertEqualsCanonicalizing(
            ['orders.view', 'orders.create', 'products.view'],
            $role->permissions->pluck('name')->all()
        );
    }

    public function test_role_creation_rejects_unknown_permission_keys(): void
    {
        [, $owner] = $this->createVendorWithOwner();
        Sanctum::actingAs($owner);

        $this->postJson('/api/roles', [
            'name'        => 'Test',
            'permissions' => ['invalid.key.foo', 'products.view'],
        ])->assertStatus(422);
    }

    public function test_role_update_persists_permission_changes(): void
    {
        [, $owner] = $this->createVendorWithOwner();
        Sanctum::actingAs($owner);

        $created = $this->postJson('/api/roles', [
            'name'        => 'Editor',
            'permissions' => ['products.view'],
        ])->assertCreated()->json('data');

        $this->putJson("/api/roles/{$created['id']}", [
            'name'        => 'Editor Pro',
            'permissions' => ['products.view', 'products.update'],
        ])->assertOk();

        $role = Role::query()->findOrFail($created['id']);
        $this->assertSame('Editor Pro', $role->name);
        $this->assertEqualsCanonicalizing(
            ['products.view', 'products.update'],
            $role->permissions->pluck('name')->all()
        );
    }

    public function test_role_clone_copies_permissions_and_assigns_new_name(): void
    {
        [$vendor, $owner] = $this->createVendorWithOwner();
        Sanctum::actingAs($owner);

        $manager = Role::query()->where('vendor_id', $vendor->id)->where('name', 'Manager')->firstOrFail();

        $response = $this->postJson("/api/roles/{$manager->id}/clone", [
            'name' => 'Manager Copy',
        ])->assertCreated();

        $clonedId = $response->json('data.id');
        $this->assertNotNull($clonedId);

        $original = $manager->fresh()->load('permissions')->permissions->pluck('name')->sort()->values()->all();
        $clone    = Role::query()->findOrFail($clonedId)->load('permissions')->permissions->pluck('name')->sort()->values()->all();

        $this->assertSame($original, $clone);
    }

    public function test_cannot_delete_role_that_has_members(): void
    {
        [$vendor, $owner] = $this->createVendorWithOwner();
        Sanctum::actingAs($owner);

        $cashier = Role::query()->where('vendor_id', $vendor->id)->where('name', 'Cashier')->firstOrFail();

        // Assign the role to a fresh user so it has 1 member.
        $user = User::query()->create([
            'vendor_id' => $vendor->id,
            'name'      => 'Sam',
            'email'     => 'sam-'.uniqid().'@example.com',
            'password'  => Hash::make('password'),
            'is_active' => true,
        ]);
        $user->roles()->sync([$cashier->id]);

        $this->deleteJson("/api/roles/{$cashier->id}")
            ->assertStatus(422)
            ->assertJsonPath('code', 'role_in_use');
    }

    // ── Vendor isolation & cross-tenant blocking ─────────────────────────────

    public function test_vendor_can_only_see_its_own_roles(): void
    {
        [$vendorA, $ownerA] = $this->createVendorWithOwner('A');
        [$vendorB]          = $this->createVendorWithOwner('B');
        Sanctum::actingAs($ownerA);

        $response = $this->getJson('/api/roles')->assertOk();
        $vendorIds = collect($response->json('data'))->pluck('id');

        $vendorBRoleIds = Role::query()->where('vendor_id', $vendorB->id)->pluck('id');
        foreach ($vendorBRoleIds as $foreignId) {
            $this->assertFalse($vendorIds->contains($foreignId), 'Cross-vendor role leaked into list');
        }
    }

    public function test_vendor_cannot_update_role_owned_by_another_vendor(): void
    {
        [, $ownerA] = $this->createVendorWithOwner('A');
        [$vendorB]  = $this->createVendorWithOwner('B');
        Sanctum::actingAs($ownerA);

        $foreignRole = Role::query()->where('vendor_id', $vendorB->id)->where('name', 'Manager')->firstOrFail();

        $this->putJson("/api/roles/{$foreignRole->id}", [
            'name'        => 'Hacked',
            'permissions' => ['products.view'],
        ])->assertStatus(404);

        $this->assertSame('Manager', $foreignRole->fresh()->name);
    }

    public function test_assigning_role_from_another_vendor_to_user_is_rejected(): void
    {
        [$vendorA, $ownerA] = $this->createVendorWithOwner('A');
        [$vendorB]          = $this->createVendorWithOwner('B');
        Sanctum::actingAs($ownerA);

        $foreignRole = Role::query()->where('vendor_id', $vendorB->id)->where('name', 'Manager')->firstOrFail();

        $this->postJson('/api/users', [
            'name'      => 'Test',
            'email'     => 'test-'.uniqid().'@example.com',
            'password'  => 'password123',
            'role_ids'  => [$foreignRole->id],
            'is_active' => true,
        ])->assertStatus(422);

        $this->assertSame(0, User::query()->where('vendor_id', $vendorA->id)->where('email', 'like', 'test-%')->count());
    }

    // ── Forbidden access ─────────────────────────────────────────────────────

    public function test_user_without_roles_manage_cannot_create_a_role(): void
    {
        [$vendor]  = $this->createVendorWithOwner();
        $cashier   = $this->createUserWithRole($vendor, 'Cashier');
        Sanctum::actingAs($cashier);

        $this->postJson('/api/roles', [
            'name'        => 'Sneaky',
            'permissions' => ['products.view'],
        ])->assertStatus(403);
    }

    public function test_cashier_cannot_access_orders_refund(): void
    {
        [$vendor]  = $this->createVendorWithOwner();
        $cashier   = $this->createUserWithRole($vendor, 'Cashier');

        $this->assertFalse($cashier->fresh()->hasPermission('orders.refund'));
        $this->assertTrue($cashier->fresh()->hasPermission('orders.create'));
    }

    // ── Direct permissions (additive overrides) ──────────────────────────────

    public function test_direct_permission_grants_access_beyond_role(): void
    {
        [$vendor]  = $this->createVendorWithOwner();
        $cashier   = $this->createUserWithRole($vendor, 'Cashier');

        $this->assertFalse($cashier->fresh()->hasPermission('orders.refund'));

        $perm = Permission::query()->where('name', 'orders.refund')->firstOrFail();
        $cashier->directPermissions()->sync([$perm->id => ['granted' => true]]);

        $this->assertTrue($cashier->fresh()->forgetPermissionCache()->hasPermission('orders.refund'));
    }

    // ── Legacy alias compatibility ───────────────────────────────────────────

    public function test_legacy_products_manage_implies_granular_keys(): void
    {
        [$vendor] = $this->createVendorWithOwner();

        // Make a custom role with ONLY the legacy meta-permission.
        $legacy = Permission::query()->where('name', 'products.manage')->firstOrFail();
        $role = Role::query()->create([
            'vendor_id' => $vendor->id,
            'name'      => 'Legacy '.uniqid(),
            'is_system' => false,
        ]);
        $role->permissions()->sync([$legacy->id]);

        $user = User::query()->create([
            'vendor_id' => $vendor->id,
            'name'      => 'Legacy User',
            'email'     => 'legacy-'.uniqid().'@example.com',
            'password'  => Hash::make('password'),
            'is_active' => true,
        ]);
        $user->roles()->sync([$role->id]);

        $fresh = $user->fresh();
        $this->assertTrue($fresh->hasPermission('products.view'));
        $this->assertTrue($fresh->hasPermission('products.create'));
        $this->assertTrue($fresh->hasPermission('products.update'));
        $this->assertTrue($fresh->hasPermission('products.delete'));
    }

    // ── auth/me payload shape ────────────────────────────────────────────────

    public function test_auth_me_includes_role_objects_and_direct_permissions(): void
    {
        [, $owner] = $this->createVendorWithOwner();
        Sanctum::actingAs($owner);

        $response = $this->getJson('/api/auth/me')->assertOk();

        $response->assertJsonPath('user.is_super_admin', false);
        $this->assertIsArray($response->json('user.role_objects'));
        $this->assertIsArray($response->json('user.direct_permissions'));
        $this->assertContains('roles.manage', $response->json('user.permissions'));
    }
}
