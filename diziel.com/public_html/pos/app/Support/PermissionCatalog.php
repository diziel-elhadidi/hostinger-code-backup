<?php

namespace App\Support;

/**
 * Read-only accessor over `config/permissions.php`.
 *
 * Provides:
 *   - structured module groups (with labels/descriptions/icons)
 *   - flat list of granular permission keys (vendor-facing)
 *   - alias expansion (legacy meta-permission ➜ granular keys)
 */
final class PermissionCatalog
{
    /** @var array<string, array<string, mixed>>|null */
    private static ?array $expansionCache = null;

    /**
     * Return the catalog modules (in display order).
     *
     * @return array<string, array<string, mixed>>
     */
    public static function modules(): array
    {
        $modules = (array) config('permissions.modules', []);
        uasort($modules, fn ($a, $b) => ($a['order'] ?? 0) <=> ($b['order'] ?? 0));

        return $modules;
    }

    /**
     * Aliases keyed by the legacy permission name.
     *
     * @return array<string, array<string, mixed>>
     */
    public static function aliases(): array
    {
        return (array) config('permissions.aliases', []);
    }

    /**
     * Default vendor roles definition.
     *
     * @return array<string, array<string, mixed>>
     */
    public static function defaultRoles(): array
    {
        return (array) config('permissions.default_roles', []);
    }

    /**
     * Flat, vendor-facing permission keys (granular only — aliases excluded).
     *
     * @return array<int, string>
     */
    public static function vendorKeys(): array
    {
        $keys = [];
        foreach (self::modules() as $module) {
            foreach (array_keys($module['permissions'] ?? []) as $key) {
                $keys[] = $key;
            }
        }

        return $keys;
    }

    /**
     * All keys including legacy aliases (used to seed the permissions table).
     *
     * @return array<int, string>
     */
    public static function allKeysIncludingAliases(): array
    {
        return array_values(array_unique(array_merge(
            self::vendorKeys(),
            array_keys(self::aliases())
        )));
    }

    /**
     * Resolve a permission key to its full metadata.
     *
     * @return array<string, mixed>|null
     */
    public static function meta(string $key): ?array
    {
        foreach (self::modules() as $moduleKey => $module) {
            if (isset($module['permissions'][$key])) {
                return [
                    'name'        => $key,
                    'module'      => $moduleKey,
                    'label'       => $module['permissions'][$key]['label'] ?? $key,
                    'description' => $module['permissions'][$key]['description'] ?? null,
                    'is_legacy'   => false,
                ];
            }
        }

        $aliases = self::aliases();
        if (isset($aliases[$key])) {
            return [
                'name'        => $key,
                'module'      => $aliases[$key]['module'] ?? 'legacy',
                'label'       => $aliases[$key]['label'] ?? $key,
                'description' => $aliases[$key]['description'] ?? null,
                'is_legacy'   => true,
            ];
        }

        return null;
    }

    /**
     * Build the expansion map (alias → granular keys) once and cache it.
     *
     * @return array<string, array<int, string>>
     */
    public static function expansionMap(): array
    {
        if (self::$expansionCache !== null) {
            return self::$expansionCache;
        }

        $map = [];
        foreach (self::aliases() as $alias => $meta) {
            $map[$alias] = (array) ($meta['expands_to'] ?? []);
        }

        return self::$expansionCache = $map;
    }

    /**
     * Expand a list of permission keys with any aliases included.
     *
     * @param  array<int, string> $keys
     * @return array<int, string>
     */
    public static function expand(array $keys): array
    {
        $expansion = self::expansionMap();
        $result = [];

        foreach ($keys as $key) {
            $result[] = $key;
            if (isset($expansion[$key])) {
                foreach ($expansion[$key] as $expanded) {
                    $result[] = $expanded;
                }
            }
        }

        return array_values(array_unique($result));
    }

    /**
     * For tests: clear the static cache between runs.
     */
    public static function clearCache(): void
    {
        self::$expansionCache = null;
    }
}
