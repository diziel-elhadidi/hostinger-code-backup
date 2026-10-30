/**
 * Shared types for the Roles & Permissions module.
 */

export interface PermissionMeta {
    name: string;
    label: string;
    description: string | null;
}

export interface PermissionModule {
    key: string;
    label: string;
    description: string | null;
    icon: string | null;
    order: number;
    permissions: PermissionMeta[];
}

export interface PermissionAlias {
    name: string;
    expands_to: string[];
    description: string | null;
}

export interface PermissionCatalogResponse {
    data: {
        modules: PermissionModule[];
        aliases: PermissionAlias[];
    };
    message: string;
}

export interface RoleRecord {
    id: string;
    name: string;
    description: string | null;
    is_system: boolean;
    is_protected: boolean;
    is_owner: boolean;
    users_count: number;
    permissions: string[];
    created_at: string | null;
    updated_at: string | null;
}

export interface RolesListResponse {
    data: RoleRecord[];
    message: string;
}

export interface RoleDetailResponse {
    data: RoleRecord;
    message: string;
}
