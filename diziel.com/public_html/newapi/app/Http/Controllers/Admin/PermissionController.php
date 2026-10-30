<?php

namespace App\Http\Controllers\Admin;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StorePermissionRequest;
use App\Http\Requests\Admin\UpdatePermissionRequest;
use App\Http\Resources\PermissionResource;
use App\Http\Resources\RoleResource;
use App\Models\Permission;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

class PermissionController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    #[OA\Get(
        path: '/admin/permissions',
        summary: 'Get all permissions',
        description: 'Retrieve a paginated list of all permissions. Results can be filtered by group and searched by name, slug, group, or description. Supports grouping permissions by group when group_by=true. Results are paginated with configurable page size. SuperAdmin only.',
        tags: ['Permissions'],
        security: [['session' => []]],
        parameters: [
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
                name: 'page',
                in: 'query',
                description: 'Page number for pagination (default: 1)',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1, minimum: 1)
            ),
            new OA\Parameter(
                name: 'per_page',
                in: 'query',
                description: 'Number of items per page (default: 15)',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 15, minimum: 1, maximum: 100)
            ),
            new OA\Parameter(
                name: 'group',
                in: 'query',
                description: 'Filter permissions by group',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'users')
            ),
            new OA\Parameter(
                name: 'search',
                in: 'query',
                description: 'Search permissions by name, slug, group, or description (partial match)',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'create')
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
                description: 'Permissions retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Permissions retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'permissions', type: 'array', items: new OA\Items(type: 'object')),
                                new OA\Property(property: 'grouped_permissions', type: 'object', nullable: true),
                                new OA\Property(
                                    property: 'pagination',
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'current_page', type: 'integer', example: 1),
                                        new OA\Property(property: 'last_page', type: 'integer', example: 4),
                                        new OA\Property(property: 'per_page', type: 'integer', example: 15),
                                        new OA\Property(property: 'total', type: 'integer', example: 50),
                                    ]
                                ),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
        ]
    )]
    public function index(Request $request): JsonResponse
    {
        $query = Permission::withCount('roles');

        $user = $request->user();
        if ($user->isOrganizationStaff()) {
            $query->where('organization_id', $user->organization_id);
        } elseif ($user->isSuperAdmin()) {
            if ($request->filled('organization_id')) {
                $query->where('organization_id', (int) $request->input('organization_id'));
            } else {
                $query->whereNull('organization_id');
            }
        }

        if ($request->has('group')) {
            $query->where('group', $request->input('group'));
        }

        if ($request->has('search')) {
            $search = $request->input('search');
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('slug', 'like', "%{$search}%")
                    ->orWhere('group', 'like', "%{$search}%")
                    ->orWhere('description', 'like', "%{$search}%");
            });
        }

        $permissions = $query->orderBy('group')
            ->orderBy('name')
            ->paginate($request->input('per_page', 15));

        // Group permissions by group
        $groupedPermissions = $permissions->items();
        if ($request->has('group_by') && $request->input('group_by') === 'true') {
            $groupedPermissions = collect($groupedPermissions)->groupBy('group')->toArray();
        }

        return ApiResponse::success([
            'permissions' => PermissionResource::collection($permissions->items()),
            'grouped_permissions' => $request->has('group_by') && $request->input('group_by') === 'true' ? $groupedPermissions : null,
            'pagination' => [
                'current_page' => $permissions->currentPage(),
                'last_page' => $permissions->lastPage(),
                'per_page' => $permissions->perPage(),
                'total' => $permissions->total(),
            ],
        ], 'Permissions retrieved successfully');
    }

    /**
     * Store a newly created resource in storage.
     */
    #[OA\Post(
        path: '/admin/permissions',
        summary: 'Create a new permission',
        description: 'Create a new permission in the system. SuperAdmin only.',
        tags: ['Permissions'],
        security: [['session' => []]],
        parameters: [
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
                required: ['name', 'slug'],
                properties: [
                    new OA\Property(property: 'name', type: 'string', example: 'Create Users'),
                    new OA\Property(property: 'slug', type: 'string', example: 'users.create'),
                    new OA\Property(property: 'description', type: 'string', nullable: true, example: 'Allow user to create new users'),
                    new OA\Property(property: 'group', type: 'string', nullable: true, example: 'users'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Permission created successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Permission created successfully'),
                        new OA\Property(property: 'data', type: 'object'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function store(StorePermissionRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $validated['organization_id'] = $request->targetOrganizationId();
        $permission = Permission::create($validated);

        return ApiResponse::success(
            new PermissionResource($permission),
            'Permission created successfully',
            201
        );
    }

    /**
     * Display the specified resource.
     */
    #[OA\Get(
        path: '/admin/permissions/{permission}',
        summary: 'Get a specific permission',
        description: 'Retrieve details of a specific permission including its assigned roles. SuperAdmin only.',
        tags: ['Permissions'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'permission',
                in: 'path',
                required: true,
                description: 'Permission ID',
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
                description: 'Permission retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Permission retrieved successfully'),
                        new OA\Property(property: 'data', type: 'object'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'Permission not found'),
        ]
    )]
    public function show(Permission $permission): JsonResponse
    {
        $permission->load('roles');

        return ApiResponse::success(
            new PermissionResource($permission),
            'Permission retrieved successfully'
        );
    }

    /**
     * Update the specified resource in storage.
     */
    #[OA\Put(
        path: '/admin/permissions/{permission}',
        summary: 'Update a permission',
        description: 'Update an existing permission. SuperAdmin only.',
        tags: ['Permissions'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'permission',
                in: 'path',
                required: true,
                description: 'Permission ID',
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
                properties: [
                    new OA\Property(property: 'name', type: 'string', example: 'Create Users'),
                    new OA\Property(property: 'slug', type: 'string', example: 'users.create'),
                    new OA\Property(property: 'description', type: 'string', nullable: true, example: 'Allow user to create new users'),
                    new OA\Property(property: 'group', type: 'string', nullable: true, example: 'users'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Permission updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Permission updated successfully'),
                        new OA\Property(property: 'data', type: 'object'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'Permission not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function update(UpdatePermissionRequest $request, Permission $permission): JsonResponse
    {
        $validated = $request->validated();
        $permission->update($validated);
        $permission->load('roles');

        return ApiResponse::success(
            new PermissionResource($permission),
            'Permission updated successfully'
        );
    }

    /**
     * Remove the specified resource from storage.
     */
    #[OA\Delete(
        path: '/admin/permissions/{permission}',
        summary: 'Delete a permission',
        description: 'Delete a permission from the system. Cannot delete permissions that have roles assigned. SuperAdmin only.',
        tags: ['Permissions'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'permission',
                in: 'path',
                required: true,
                description: 'Permission ID',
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
                description: 'Permission deleted successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Permission deleted successfully'),
                        new OA\Property(property: 'data', type: 'null', nullable: true),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'Permission not found'),
            new OA\Response(response: 422, description: 'Cannot delete permission with assigned roles'),
        ]
    )]
    public function destroy(Permission $permission): JsonResponse
    {
        // Check if permission has roles assigned
        if ($permission->roles()->count() > 0) {
            return ApiResponse::error(
                'Cannot delete permission with assigned roles',
                'Please remove this permission from all roles before deleting it.',
                422
            );
        }

        $permission->delete();

        return ApiResponse::success(null, 'Permission deleted successfully');
    }

    /**
     * Get roles for a permission.
     */
    #[OA\Get(
        path: '/admin/permissions/{permission}/roles',
        summary: 'Get roles for a permission',
        description: 'Retrieve all roles that have been assigned a specific permission. SuperAdmin only.',
        tags: ['Permissions'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'permission',
                in: 'path',
                required: true,
                description: 'Permission ID',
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
                description: 'Permission roles retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Permission roles retrieved successfully'),
                        new OA\Property(property: 'data', type: 'array', items: new OA\Items(type: 'object')),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'Permission not found'),
        ]
    )]
    public function roles(Permission $permission): JsonResponse
    {
        $roles = $permission->roles()->get();

        return ApiResponse::success(
            RoleResource::collection($roles),
            'Permission roles retrieved successfully'
        );
    }

    /**
     * Get all permission groups.
     */
    #[OA\Get(
        path: '/admin/permissions/groups/list',
        summary: 'Get all permission groups',
        description: 'Retrieve a list of all distinct permission groups in the system. SuperAdmin only.',
        tags: ['Permissions'],
        security: [['session' => []]],
        parameters: [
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
                description: 'Permission groups retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Permission groups retrieved successfully'),
                        new OA\Property(property: 'data', type: 'array', items: new OA\Items(type: 'string'), example: ['users', 'drivers', 'organization', 'organization-admins', 'products', 'orders', 'trips']),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
        ]
    )]
    public function groups(Request $request): JsonResponse
    {
        $groupsQuery = Permission::distinct()->whereNotNull('group');
        $user = $request->user();
        if ($user->isOrganizationStaff()) {
            $groupsQuery->where('organization_id', $user->organization_id);
        } elseif ($user->isSuperAdmin()) {
            if ($request->filled('organization_id')) {
                $groupsQuery->where('organization_id', (int) $request->input('organization_id'));
            } else {
                $groupsQuery->whereNull('organization_id');
            }
        }

        $groups = $groupsQuery
            ->pluck('group')
            ->filter()
            ->sort()
            ->values();

        return ApiResponse::success(
            $groups,
            'Permission groups retrieved successfully'
        );
    }
}
