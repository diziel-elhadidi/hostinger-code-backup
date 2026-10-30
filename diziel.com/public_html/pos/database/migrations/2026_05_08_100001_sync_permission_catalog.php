<?php

use App\Models\Permission;
use App\Models\Role;
use App\Models\Vendor;
use App\Services\PermissionRegistryService;
use App\Services\VendorRoleService;
use App\Support\PermissionCatalog;
use Illuminate\Database\Migrations\Migration;

/**
 * One-shot data migration that:
 *   1. Syncs the centralised permission catalog into the `permissions` table.
 *   2. Re-syncs every existing vendor's Owner role to ALL vendor permissions.
 *   3. Maps legacy meta-permissions on existing roles to their granular
 *      counterparts so previously-granted access continues to work.
 *
 * Idempotent: re-running causes no data loss.
 */
return new class extends Migration
{
    public function up(): void
    {
        /** @var PermissionRegistryService $registry */
        $registry = app(PermissionRegistryService::class);
        $registry->sync();

        /** @var VendorRoleService $roleService */
        $roleService = app(VendorRoleService::class);

        $vendors = Vendor::query()->whereNull('deleted_at')->get();

        foreach ($vendors as $vendor) {
            // Provision any missing default roles (does NOT reset existing ones except Owner).
            $roleService->provisionDefaults($vendor);
        }

        // For every existing role, expand legacy aliases to granular permissions
        // (additive — never removes anything currently granted).
        $expansionMap = PermissionCatalog::expansionMap();
        $namesToIds = Permission::query()->pluck('id', 'name')->all();

        Role::query()->cursor()->each(function (Role $role) use ($expansionMap, $namesToIds) {
            $role->load('permissions');
            $current = $role->permissions->pluck('name')->all();
            $additions = [];

            foreach ($current as $name) {
                if (isset($expansionMap[$name])) {
                    foreach ($expansionMap[$name] as $expanded) {
                        if (isset($namesToIds[$expanded])) {
                            $additions[] = $namesToIds[$expanded];
                        }
                    }
                }
            }

            if (! empty($additions)) {
                $role->permissions()->syncWithoutDetaching(array_values(array_unique($additions)));
            }
        });
    }

    public function down(): void
    {
        // Catalog sync cannot be rolled back safely (it's data-shape, not schema).
    }
};
