<?php

namespace App\Services\Organization;

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Support\Facades\DB;

class OrganizationTemplatePermissionsSyncService
{
    /**
     * Copy any platform template permissions missing for this organization, then
     * re-sync org roles (admin, manager, support, viewer) to match template roles by slug.
     *
     * @return array{permissions_created: int, roles_synced: int}
     */
    public function syncOrganization(int $organizationId, bool $dryRun = false): array
    {
        $created = 0;
        $rolesSynced = 0;

        $templates = Permission::whereNull('organization_id')->orderBy('id')->get();
        if ($templates->isEmpty()) {
            return ['permissions_created' => 0, 'roles_synced' => 0];
        }

        if ($dryRun) {
            foreach ($templates as $tpl) {
                $exists = Permission::query()
                    ->where('organization_id', $organizationId)
                    ->where('slug', $tpl->slug)
                    ->exists();

                if (! $exists) {
                    $created++;
                }
            }

            return [
                'permissions_created' => $created,
                'roles_synced' => 0,
            ];
        }

        DB::transaction(function () use ($organizationId, $templates, &$created, &$rolesSynced): void {
            foreach ($templates as $tpl) {
                $exists = Permission::query()
                    ->where('organization_id', $organizationId)
                    ->where('slug', $tpl->slug)
                    ->exists();

                if ($exists) {
                    continue;
                }

                Permission::create([
                    'organization_id' => $organizationId,
                    'name' => $tpl->name,
                    'slug' => $tpl->slug,
                    'group' => $tpl->group,
                    'description' => $tpl->description,
                ]);
                $created++;
            }

            $templateRoles = Role::whereNull('organization_id')->get();
            foreach ($templateRoles as $templateRole) {
                $orgRole = Role::query()
                    ->where('organization_id', $organizationId)
                    ->where('slug', $templateRole->slug)
                    ->first();

                if (! $orgRole) {
                    continue;
                }

                $slugs = $templateRole->permissions()->pluck('slug');
                $ids = Permission::query()
                    ->where('organization_id', $organizationId)
                    ->whereIn('slug', $slugs)
                    ->pluck('id')
                    ->all();

                $orgRole->syncPermissions($ids);
                $rolesSynced++;
            }
        });

        return [
            'permissions_created' => $created,
            'roles_synced' => $rolesSynced,
        ];
    }

    /**
     * @return list<int>
     */
    public function organizationIdsWithScopedPermissions(): array
    {
        return Permission::query()
            ->whereNotNull('organization_id')
            ->distinct()
            ->orderBy('organization_id')
            ->pluck('organization_id')
            ->map(fn ($id) => (int) $id)
            ->all();
    }
}
