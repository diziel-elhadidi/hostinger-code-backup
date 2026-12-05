import i18n from '@/i18n';

/**
 * Localised label/description for a permission key.
 * Falls back to the value provided by the backend (config/permissions.php)
 * when no translation entry exists.
 */
export function permissionLabel(name: string, fallback?: string): string {
    const key = `permissionsCatalog.permissions.${name}.label`;
    const t = i18n.t(key);
    return t === key ? (fallback ?? name) : t;
}

export function permissionDescription(name: string, fallback?: string | null): string {
    const key = `permissionsCatalog.permissions.${name}.description`;
    const t = i18n.t(key);
    if (t === key) return fallback ?? '';
    return t;
}

export function moduleLabel(moduleKey: string, fallback?: string): string {
    const key = `permissionsCatalog.modules.${moduleKey}.label`;
    const t = i18n.t(key);
    return t === key ? (fallback ?? moduleKey) : t;
}

export function moduleDescription(moduleKey: string, fallback?: string | null): string {
    const key = `permissionsCatalog.modules.${moduleKey}.description`;
    const t = i18n.t(key);
    if (t === key) return fallback ?? '';
    return t;
}

/**
 * Localised name/description for a *system* role (Owner, Manager, …).
 * Custom (vendor-created) role names are returned untouched.
 */
export function roleName(name: string, isSystem: boolean): string {
    if (!isSystem) return name;
    const key = `roles.systemNames.${name}`;
    const t = i18n.t(key);
    return t === key ? name : t;
}

export function roleDescription(name: string, fallback: string | null | undefined, isSystem: boolean): string {
    if (!isSystem) return fallback ?? '';
    const key = `roles.systemDescriptions.${name}`;
    const t = i18n.t(key);
    if (t === key) return fallback ?? '';
    return t;
}
