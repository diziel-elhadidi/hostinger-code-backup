<?php

namespace App\Http\Controllers\Admin;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\AssignRoleToUserRequest;
use App\Http\Requests\Admin\AssignUserRolesRequest;
use App\Http\Resources\PermissionResource;
use App\Http\Resources\RoleResource;
use App\Models\Role;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

class UserRoleController extends Controller
{
    /**
     * Tenant admins may only manage users in their organization.
     */
    private function ensureTenantCanAccessUser(User $user): void
    {
        $auth = request()->user();
        if (! $auth) {
            abort(401);
        }
        if ($auth->isSuperAdmin()) {
            return;
        }
        if ($auth->isOrganizationStaff() && (int) $user->organization_id === (int) $auth->organization_id) {
            return;
        }
        abort(403);
    }

    /**
     * Get all roles for a user.
     */
    #[OA\Get(
        path: '/admin/users/{user}/roles',
        summary: 'Get all roles for a user',
        description: 'Retrieve all roles assigned to a specific user. SuperAdmin only.',
        tags: ['Roles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'user',
                in: 'path',
                required: true,
                description: 'User ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'User roles retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'User roles retrieved successfully'),
                        new OA\Property(property: 'data', type: 'array', items: new OA\Items(type: 'object')),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'User not found'),
        ]
    )]
    public function getUserRoles(User $user): JsonResponse
    {
        $this->ensureTenantCanAccessUser($user);

        $user->load('roles');

        return ApiResponse::success(
            RoleResource::collection($user->roles),
            'User roles retrieved successfully'
        );
    }

    /**
     * Get all permissions for a user (through roles).
     */
    #[OA\Get(
        path: '/admin/users/{user}/roles/permissions',
        summary: 'Get all permissions for a user',
        description: 'Retrieve all permissions for a user through their assigned roles. Can be filtered by group and grouped by permission group. SuperAdmin only.',
        tags: ['Roles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'user',
                in: 'path',
                required: true,
                description: 'User ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'group',
                in: 'query',
                description: 'Filter permissions by group',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'users')
            ),
            new OA\Parameter(
                name: 'group_by',
                in: 'query',
                description: 'Group permissions by group when set to "true"',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['true', 'false'], example: 'true')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'User permissions retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'User permissions retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'permissions', type: 'array', items: new OA\Items(type: 'object')),
                                new OA\Property(property: 'grouped_permissions', type: 'object', nullable: true),
                                new OA\Property(property: 'permissions_count', type: 'integer', example: 25),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'User not found'),
        ]
    )]
    public function getUserPermissions(User $user, Request $request): JsonResponse
    {
        $this->ensureTenantCanAccessUser($user);

        $permissions = $user->getPermissions();

        if ($request->has('group')) {
            $permissions = $permissions->where('group', $request->input('group'));
        }

        // Group permissions by group if requested
        $groupedPermissions = null;
        if ($request->has('group_by') && $request->input('group_by') === 'true') {
            $groupedPermissions = $permissions->groupBy('group')->toArray();
        }

        return ApiResponse::success([
            'permissions' => PermissionResource::collection($permissions),
            'grouped_permissions' => $groupedPermissions,
            'permissions_count' => $permissions->count(),
        ], 'User permissions retrieved successfully');
    }

    /**
     * Check if user has a specific permission.
     */
    #[OA\Get(
        path: '/admin/users/{user}/permissions/check/{permissionSlug}',
        summary: 'Check if user has a specific permission',
        description: 'Check if a user has a specific permission by permission slug. SuperAdmin only.',
        tags: ['Roles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'user',
                in: 'path',
                required: true,
                description: 'User ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'permissionSlug',
                in: 'path',
                required: true,
                description: 'Permission slug',
                schema: new OA\Schema(type: 'string', example: 'users.create')
            ),
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Permission check result',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'User has permission'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'has_permission', type: 'boolean', example: true),
                                new OA\Property(property: 'permission_slug', type: 'string', example: 'users.create'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'User not found'),
        ]
    )]
    public function checkPermission(User $user, string $permissionSlug): JsonResponse
    {
        $this->ensureTenantCanAccessUser($user);

        $hasPermission = $user->hasPermission($permissionSlug);

        return ApiResponse::success([
            'has_permission' => $hasPermission,
            'permission_slug' => $permissionSlug,
        ], $hasPermission ? 'User has permission' : 'User does not have permission');
    }

    /**
     * Check if user has a specific role.
     */
    #[OA\Get(
        path: '/admin/users/{user}/roles/check-role/{roleSlug}',
        summary: 'Check if user has a specific role',
        description: 'Check if a user has a specific role by role slug. SuperAdmin only.',
        tags: ['Roles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'user',
                in: 'path',
                required: true,
                description: 'User ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'roleSlug',
                in: 'path',
                required: true,
                description: 'Role slug',
                schema: new OA\Schema(type: 'string', example: 'administrator')
            ),
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Role check result',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'User has role'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'has_role', type: 'boolean', example: true),
                                new OA\Property(property: 'role_slug', type: 'string', example: 'administrator'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'User not found'),
        ]
    )]
    public function checkRole(User $user, string $roleSlug): JsonResponse
    {
        $this->ensureTenantCanAccessUser($user);

        $hasRole = $user->hasRole($roleSlug);

        return ApiResponse::success([
            'has_role' => $hasRole,
            'role_slug' => $roleSlug,
        ], $hasRole ? 'User has role' : 'User does not have role');
    }

    /**
     * Assign a role to a user.
     */
    #[OA\Post(
        path: '/admin/users/{user}/roles',
        summary: 'Assign a role to a user',
        description: 'Assign a role to a user. The role must be active. SuperAdmin only.',
        tags: ['Roles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'user',
                in: 'path',
                required: true,
                description: 'User ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['role_id'],
                properties: [
                    new OA\Property(property: 'role_id', type: 'integer', example: 1),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Role assigned to user successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Role assigned to user successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'user', type: 'object'),
                                new OA\Property(property: 'role', type: 'object'),
                                new OA\Property(property: 'roles', type: 'array', items: new OA\Items(type: 'object')),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'User or role not found'),
            new OA\Response(response: 422, description: 'Cannot assign inactive role'),
        ]
    )]
    public function assignRole(AssignRoleToUserRequest $request, User $user): JsonResponse
    {
        $this->ensureTenantCanAccessUser($user);

        $validated = $request->validated();
        $roleId = $validated['role_id'];

        $role = Role::findOrFail($roleId);

        if (! $role->is_active) {
            return ApiResponse::error(
                'Cannot assign inactive role',
                'Please activate the role before assigning it to a user.',
                422
            );
        }

        $user->assignRole($role);
        $user->load('roles');

        return ApiResponse::success(
            [
                'user' => [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                ],
                'role' => new RoleResource($role),
                'roles' => RoleResource::collection($user->roles),
            ],
            'Role assigned to user successfully'
        );
    }

    /**
     * Sync roles for a user (replace all existing roles).
     */
    #[OA\Put(
        path: '/admin/users/{user}/roles',
        summary: 'Sync roles for a user',
        description: 'Replace all existing roles for a user with the provided roles. All roles must be active. SuperAdmin only.',
        tags: ['Roles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'user',
                in: 'path',
                required: true,
                description: 'User ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['role_ids'],
                properties: [
                    new OA\Property(property: 'role_ids', type: 'array', items: new OA\Items(type: 'integer'), example: [1, 2]),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'User roles synced successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'User roles synced successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'user', type: 'object'),
                                new OA\Property(property: 'roles', type: 'array', items: new OA\Items(type: 'object')),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'User not found'),
            new OA\Response(response: 422, description: 'Cannot assign inactive roles'),
        ]
    )]
    public function syncRoles(AssignUserRolesRequest $request, User $user): JsonResponse
    {
        $this->ensureTenantCanAccessUser($user);

        $validated = $request->validated();
        $roleIds = $validated['role_ids'];

        // Check if all roles are active
        $inactiveRoles = Role::whereIn('id', $roleIds)->where('is_active', false)->pluck('name');
        if ($inactiveRoles->isNotEmpty()) {
            return ApiResponse::error(
                'Cannot assign inactive roles',
                'The following roles are inactive: '.$inactiveRoles->join(', '),
                422
            );
        }

        $user->syncRoles($roleIds);
        $user->load('roles');

        return ApiResponse::success(
            [
                'user' => [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                ],
                'roles' => RoleResource::collection($user->roles),
            ],
            'User roles synced successfully'
        );
    }

    /**
     * Remove a role from a user.
     */
    #[OA\Delete(
        path: '/admin/users/{user}/roles/{role}',
        summary: 'Remove a role from a user',
        description: 'Remove a specific role from a user. SuperAdmin only.',
        tags: ['Roles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'user',
                in: 'path',
                required: true,
                description: 'User ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'role',
                in: 'path',
                required: true,
                description: 'Role ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Role removed from user successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Role removed from user successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'user', type: 'object'),
                                new OA\Property(property: 'roles', type: 'array', items: new OA\Items(type: 'object')),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'User or role not found'),
            new OA\Response(response: 422, description: 'User does not have this role'),
        ]
    )]
    public function removeRole(User $user, Role $role): JsonResponse
    {
        $this->ensureTenantCanAccessUser($user);

        if (! $user->hasRole($role->slug)) {
            return ApiResponse::error(
                'User does not have this role',
                'The user does not have the specified role.',
                422
            );
        }

        $user->removeRole($role);
        $user->load('roles');

        return ApiResponse::success(
            [
                'user' => [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                ],
                'roles' => RoleResource::collection($user->roles),
            ],
            'Role removed from user successfully'
        );
    }
}
