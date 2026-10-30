<?php

namespace App\Policies;

use App\Models\Role;
use App\Models\User;

/**
 * Vendor-scoped Role authorisation policy.
 *
 * Rules:
 *   - Users can only see / mutate roles that belong to their own vendor.
 *   - The Owner / protected roles are read-only via this policy
 *     (any UI-driven mutation must short-circuit on `role.is_protected`).
 *   - Permission gating is layered on top via middleware (`roles.view`/`roles.manage`).
 */
class RolePolicy
{
    public function viewAny(User $user): bool
    {
        return $user->hasPermission('roles.view') || $user->hasPermission('roles.manage');
    }

    public function view(User $user, Role $role): bool
    {
        if (! $this->sameVendor($user, $role)) {
            return false;
        }

        return $user->hasPermission('roles.view') || $user->hasPermission('roles.manage');
    }

    public function create(User $user): bool
    {
        return $user->hasPermission('roles.manage');
    }

    public function update(User $user, Role $role): bool
    {
        if (! $this->sameVendor($user, $role)) {
            return false;
        }

        if ($role->is_protected || $role->isOwner()) {
            return false;
        }

        return $user->hasPermission('roles.manage');
    }

    public function delete(User $user, Role $role): bool
    {
        if (! $this->sameVendor($user, $role)) {
            return false;
        }

        if ($role->is_protected || $role->isOwner() || $role->is_system) {
            return false;
        }

        return $user->hasPermission('roles.manage');
    }

    public function clone(User $user, Role $role): bool
    {
        if (! $this->sameVendor($user, $role)) {
            return false;
        }

        return $user->hasPermission('roles.manage');
    }

    private function sameVendor(User $user, Role $role): bool
    {
        return $role->vendor_id !== null && $role->vendor_id === $user->vendor_id;
    }
}
