<?php

namespace App\Services\Organization;

use App\Models\Organization;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class OrganizationRolesPermissionsBootstrapService
{
    /**
     * Remove all org-scoped roles and permissions (pivot rows first), e.g. before --force re-bootstrap.
     */
    public function purgeOrganizationRolesAndPermissions(int $organizationId): void
    {
        DB::transaction(function () use ($organizationId): void {
            $roleIds = Role::where('organization_id', $organizationId)->pluck('id');
            $permissionIds = Permission::where('organization_id', $organizationId)->pluck('id');

            if ($roleIds->isNotEmpty()) {
                DB::table('user_role')->whereIn('role_id', $roleIds)->delete();
                DB::table('role_permission')->whereIn('role_id', $roleIds)->delete();
                Role::whereIn('id', $roleIds)->delete();
            }

            if ($permissionIds->isNotEmpty()) {
                DB::table('role_permission')->whereIn('permission_id', $permissionIds)->delete();
                Permission::whereIn('id', $permissionIds)->delete();
            }
        });
    }

    /**
     * Clone platform template permissions and roles (organization_id null) for this organization,
     * then assign the org "admin" role to the tenant admin user.
     */
    public function bootstrap(Organization $organization, User $tenantAdmin): void
    {
        DB::transaction(function () use ($organization, $tenantAdmin): void {
            $templates = Permission::whereNull('organization_id')->orderBy('id')->get();
            if ($templates->isEmpty()) {
                throw new \RuntimeException(
                    'No platform permission templates found. Run: php artisan db:seed --class=PermissionSeeder'
                );
            }

            $idMap = [];
            foreach ($templates as $tpl) {
                $copy = Permission::create([
                    'organization_id' => $organization->id,
                    'name' => $tpl->name,
                    'slug' => $tpl->slug,
                    'group' => $tpl->group,
                    'description' => $tpl->description,
                ]);
                $idMap[$tpl->id] = $copy->id;
            }

            $templateRoles = Role::whereNull('organization_id')->orderBy('id')->get();
            if ($templateRoles->isEmpty()) {
                throw new \RuntimeException(
                    'No platform role templates found. Run: php artisan db:seed --class=RoleSeeder'
                );
            }

            $adminRoleCopy = null;

            foreach ($templateRoles as $tplRole) {
                $newRole = Role::create([
                    'organization_id' => $organization->id,
                    'name' => $tplRole->name,
                    'slug' => $tplRole->slug,
                    'description' => $tplRole->description,
                    'is_active' => $tplRole->is_active,
                ]);

                $oldPermIds = $tplRole->permissions()->pluck('permissions.id');
                $newPermIds = $oldPermIds
                    ->map(fn (int|string $oldId) => $idMap[(int) $oldId] ?? null)
                    ->filter()
                    ->values()
                    ->all();

                $newRole->syncPermissions($newPermIds);

                if ($tplRole->slug === 'admin') {
                    $adminRoleCopy = $newRole;
                }
            }

            if ($adminRoleCopy) {
                $tenantAdmin->assignRole($adminRoleCopy);
            }
        });
    }
}
