<?php

namespace App\Services;

use App\Models\Permission;
use App\Models\Role;
use App\Models\Vendor;
use App\Support\PermissionCatalog;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Authoritative service for all vendor role mutations.
 *
 * Enforces:
 *   - vendor_id isolation (cannot create / edit cross-tenant)
 *   - Owner role protection (single owner per vendor, immutable, non-deletable)
 *   - Permission scope (only vendor-facing permissions can be assigned to vendor roles)
 *   - Unique role name per vendor
 *
 * All write methods are wrapped in a DB transaction.
 */
class VendorRoleService
{
    public function __construct(private readonly PermissionRegistryService $registry) {}

    /**
     * Provision the catalog default roles for a freshly created vendor.
     *
     * Idempotent — safe to call multiple times. Existing roles are left as-is
     * unless `forceReset = true`.
     */
    public function provisionDefaults(Vendor $vendor, bool $forceReset = false): Collection
    {
        return DB::transaction(function () use ($vendor, $forceReset) {
            $defaults = PermissionCatalog::defaultRoles();
            $vendorPermissionIds = $this->registry->vendorPermissionIds();

            $created = collect();

            foreach ($defaults as $name => $meta) {
                $role = Role::query()
                    ->where('vendor_id', $vendor->id)
                    ->where('name', $name)
                    ->first();

                if ($role && ! $forceReset && $name !== 'Owner') {
                    $created->push($role);
                    continue;
                }

                if (! $role) {
                    $role = Role::create([
                        'vendor_id'    => $vendor->id,
                        'name'         => $name,
                        'description'  => $meta['description'] ?? null,
                        'is_system'    => true,
                        'is_protected' => (bool) ($meta['is_protected'] ?? false),
                    ]);
                } elseif ($name === 'Owner') {
                    // Owner always re-syncs to wildcard so new permissions in the catalog
                    // are picked up automatically (e.g. after a deploy adds a new module).
                    $role->fill([
                        'description'  => $meta['description'] ?? $role->description,
                        'is_system'    => true,
                        'is_protected' => true,
                    ])->save();
                }

                $ids = match (true) {
                    ($meta['permissions'] ?? null) === '*'        => $vendorPermissionIds,
                    is_array($meta['permissions'] ?? null)        => $this->registry->resolveIds($meta['permissions']),
                    default                                       => [],
                };

                $role->permissions()->sync($ids);
                $created->push($role);
            }

            return $created;
        });
    }

    /**
     * Re-sync the Owner role to all vendor permissions. Used by the catalog-sync
     * migration to pick up newly defined modules.
     */
    public function refreshOwnerForAllVendors(): int
    {
        $vendorPermissionIds = $this->registry->vendorPermissionIds();
        $count = 0;

        Role::query()
            ->where('name', 'Owner')
            ->whereNotNull('vendor_id')
            ->cursor()
            ->each(function (Role $role) use ($vendorPermissionIds, &$count) {
                $role->fill(['is_system' => true, 'is_protected' => true])->save();
                $role->permissions()->sync($vendorPermissionIds);
                $count++;
            });

        return $count;
    }

    /**
     * @param  array<string, mixed> $payload
     * @param  array<int, string>   $permissionKeys
     */
    public function createRole(Vendor $vendor, array $payload, array $permissionKeys): Role
    {
        return DB::transaction(function () use ($vendor, $payload, $permissionKeys) {
            $name = trim((string) $payload['name']);

            $this->guardName($vendor, $name, null);
            if ($name === 'Owner') {
                throw new RuntimeException('"Owner" is a reserved role name.');
            }

            $role = Role::create([
                'vendor_id'    => $vendor->id,
                'name'         => $name,
                'description'  => $payload['description'] ?? null,
                'is_system'    => false,
                'is_protected' => false,
            ]);

            $role->permissions()->sync(
                $this->resolveAssignableIds($permissionKeys)
            );

            return $role->load('permissions');
        });
    }

    /**
     * @param  array<string, mixed> $payload
     * @param  array<int, string>|null $permissionKeys  null = leave unchanged
     */
    public function updateRole(Role $role, array $payload, ?array $permissionKeys = null): Role
    {
        return DB::transaction(function () use ($role, $payload, $permissionKeys) {
            if ($role->is_protected || $role->isOwner()) {
                throw new RuntimeException('The Owner role cannot be edited.');
            }

            if (array_key_exists('name', $payload) && $payload['name'] !== null) {
                $newName = trim((string) $payload['name']);
                if ($newName !== $role->name) {
                    $this->guardName(
                        Vendor::find($role->vendor_id),
                        $newName,
                        $role->id
                    );
                    if ($newName === 'Owner') {
                        throw new RuntimeException('"Owner" is a reserved role name.');
                    }
                }
                $role->name = $newName;
            }

            if (array_key_exists('description', $payload)) {
                $role->description = $payload['description'];
            }

            $role->save();

            if (is_array($permissionKeys)) {
                $role->permissions()->sync(
                    $this->resolveAssignableIds($permissionKeys)
                );
            }

            return $role->load('permissions');
        });
    }

    public function cloneRole(Role $source, string $newName): Role
    {
        return DB::transaction(function () use ($source, $newName) {
            $vendor = Vendor::find($source->vendor_id);
            if (! $vendor) {
                throw new RuntimeException('Cannot clone a role outside a vendor scope.');
            }

            $name = trim($newName);
            $this->guardName($vendor, $name, null);
            if ($name === 'Owner') {
                throw new RuntimeException('"Owner" is a reserved role name.');
            }

            $clone = Role::create([
                'vendor_id'    => $vendor->id,
                'name'         => $name,
                'description'  => $source->description,
                'is_system'    => false,
                'is_protected' => false,
            ]);

            $clone->permissions()->sync($source->permissions->pluck('id')->all());

            return $clone->load('permissions');
        });
    }

    public function deleteRole(Role $role): void
    {
        if ($role->is_protected || $role->isOwner()) {
            throw new RuntimeException('The Owner role cannot be deleted.');
        }

        DB::transaction(function () use ($role) {
            // Detach members and permissions then soft-delete
            $role->users()->detach();
            $role->permissions()->detach();
            $role->delete();
        });
    }

    /**
     * Filter incoming permission keys to vendor-facing ones only and return their IDs.
     *
     * @param  array<int, string> $keys
     * @return array<int, string>
     */
    private function resolveAssignableIds(array $keys): array
    {
        $allowed = array_flip(PermissionCatalog::vendorKeys());
        $filtered = array_values(array_filter($keys, fn ($k) => isset($allowed[$k])));

        return $this->registry->resolveIds($filtered);
    }

    private function guardName(?Vendor $vendor, string $name, ?string $ignoreRoleId): void
    {
        if (! $vendor) {
            throw new RuntimeException('Vendor scope is required.');
        }

        if ($name === '') {
            throw new RuntimeException('Role name is required.');
        }

        $exists = Role::query()
            ->where('vendor_id', $vendor->id)
            ->where('name', $name)
            ->when($ignoreRoleId, fn ($q) => $q->where('id', '!=', $ignoreRoleId))
            ->exists();

        if ($exists) {
            throw new RuntimeException("A role named \"{$name}\" already exists in this workspace.");
        }
    }
}
