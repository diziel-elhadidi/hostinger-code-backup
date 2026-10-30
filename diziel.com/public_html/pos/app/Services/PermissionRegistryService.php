<?php

namespace App\Services;

use App\Models\Permission;
use App\Support\PermissionCatalog;

/**
 * Syncs the permission catalog (config/permissions.php) into the database.
 *
 * Idempotent: safe to run on every deploy / migration / boot.
 * - Inserts any missing permission rows.
 * - Updates label/description/module/is_legacy for changed rows.
 * - Does NOT delete obsolete rows automatically (those would orphan role pivots);
 *   the operator must use `php artisan tinker` to remove permissions deliberately.
 */
class PermissionRegistryService
{
    public function sync(): array
    {
        $created = 0;
        $updated = 0;

        foreach (PermissionCatalog::modules() as $moduleKey => $module) {
            foreach (($module['permissions'] ?? []) as $key => $meta) {
                $perm = Permission::firstOrNew(['name' => $key]);
                $exists = $perm->exists;

                $perm->fill([
                    'name'        => $key,
                    'group'       => $moduleKey,
                    'module'      => $moduleKey,
                    'label'       => $meta['label']       ?? $key,
                    'description' => $meta['description'] ?? null,
                    'is_legacy'   => false,
                ]);

                if ($perm->isDirty()) {
                    $perm->save();
                    $exists ? $updated++ : $created++;
                } elseif (! $exists) {
                    $perm->save();
                    $created++;
                }
            }
        }

        foreach (PermissionCatalog::aliases() as $key => $meta) {
            $perm = Permission::firstOrNew(['name' => $key]);
            $exists = $perm->exists;

            $perm->fill([
                'name'        => $key,
                'group'       => $meta['module'] ?? 'legacy',
                'module'      => $meta['module'] ?? 'legacy',
                'label'       => $meta['label'] ?? $key,
                'description' => $meta['description'] ?? null,
                'is_legacy'   => true,
            ]);

            if ($perm->isDirty()) {
                $perm->save();
                $exists ? $updated++ : $created++;
            } elseif (! $exists) {
                $perm->save();
                $created++;
            }
        }

        return ['created' => $created, 'updated' => $updated];
    }

    /**
     * Resolve a list of permission keys (granular + legacy) to their IDs.
     *
     * @param  array<int, string> $keys
     * @return array<int, string>
     */
    public function resolveIds(array $keys): array
    {
        if (empty($keys)) {
            return [];
        }

        return Permission::query()
            ->whereIn('name', $keys)
            ->pluck('id')
            ->all();
    }

    /**
     * Vendor-facing permissions only (excludes legacy aliases). Returns IDs.
     *
     * @return array<int, string>
     */
    public function vendorPermissionIds(): array
    {
        return Permission::query()
            ->where('is_legacy', false)
            ->pluck('id')
            ->all();
    }
}
