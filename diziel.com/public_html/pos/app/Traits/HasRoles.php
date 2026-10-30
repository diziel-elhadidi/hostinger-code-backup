<?php

namespace App\Traits;

use App\Support\PermissionCatalog;
use Illuminate\Support\Collection;

/**
 * RBAC helper for the User model.
 *
 * Effective permission resolution order:
 *   1. Super admins → unrestricted (everything returns true)
 *   2. Owner role   → expands to ALL vendor permissions defined in the catalog
 *   3. Role pivot   → role_user → role permissions (collected, deduped)
 *   4. Direct user permissions (additive only — `granted = true`)
 *   5. Alias expansion → legacy meta-permissions imply granular ones
 *
 * The cached collection is reset whenever the trait detects a relationship
 * mutation (call `$user->forgetPermissionCache()` after sync operations).
 */
trait HasRoles
{
    /** @var Collection<int, string>|null */
    private ?Collection $cachedPermissions = null;

    private ?bool $cachedIsOwner = null;

    public function allPermissions(): Collection
    {
        if ($this->cachedPermissions !== null) {
            return $this->cachedPermissions;
        }

        if ($this->is_super_admin) {
            // Super admin sees everything — return the entire catalog (incl. legacy keys).
            return $this->cachedPermissions = collect(PermissionCatalog::allKeysIncludingAliases());
        }

        $this->loadMissing(['roles.permissions', 'directPermissions']);

        $rolePerms   = $this->roles->flatMap(fn ($role) => $role->permissions->pluck('name'));
        $directPerms = $this->directPermissions
            ->filter(fn ($p) => (bool) ($p->pivot->granted ?? true))
            ->pluck('name');

        $base = $rolePerms->concat($directPerms);

        if ($this->ownsRole()) {
            // Owner role implicitly carries every vendor permission.
            $base = $base->concat(PermissionCatalog::vendorKeys());
        }

        $expanded = PermissionCatalog::expand($base->all());

        return $this->cachedPermissions = collect($expanded)->unique()->values();
    }

    public function hasPermission(string $permission): bool
    {
        if ($this->is_super_admin) {
            return true;
        }

        return $this->allPermissions()->contains($permission);
    }

    public function hasAnyPermission(array $permissions): bool
    {
        if ($this->is_super_admin) {
            return true;
        }

        $perms = $this->allPermissions();
        foreach ($permissions as $p) {
            if ($perms->contains($p)) {
                return true;
            }
        }

        return false;
    }

    public function hasRole(string $role): bool
    {
        $this->loadMissing('roles');

        return $this->roles->pluck('name')->contains($role);
    }

    public function hasAnyRole(array $roles): bool
    {
        $this->loadMissing('roles');

        return $this->roles->pluck('name')->intersect($roles)->isNotEmpty();
    }

    public function ownsRole(): bool
    {
        if ($this->cachedIsOwner !== null) {
            return $this->cachedIsOwner;
        }

        $this->loadMissing('roles');

        return $this->cachedIsOwner = $this->roles->contains(fn ($r) => $r->name === 'Owner');
    }

    /**
     * Reset the in-memory permission cache. Call after `roles()->sync()` or
     * `directPermissions()->sync()`.
     */
    public function forgetPermissionCache(): static
    {
        $this->cachedPermissions = null;
        $this->cachedIsOwner = null;

        return $this;
    }
}
