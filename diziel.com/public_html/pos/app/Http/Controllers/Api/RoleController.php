<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Role\CloneRoleRequest;
use App\Http\Requests\Role\StoreRoleRequest;
use App\Http\Requests\Role\UpdateRoleRequest;
use App\Models\Role;
use App\Models\Vendor;
use App\Services\ActivityLogService;
use App\Services\VendorRoleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class RoleController extends Controller
{
    public function __construct(
        private readonly VendorRoleService $roleService,
        private readonly ActivityLogService $activityLog,
    ) {}

    /**
     * GET /roles
     *
     * Returns every role for the authenticated user's vendor, with member
     * counts and the (granular) permission keys assigned to each role.
     */
    public function index(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $roles = Role::query()
            ->with(['permissions:id,name'])
            ->withCount('users')
            ->where('vendor_id', $vendorId)
            ->orderByRaw("CASE WHEN name = 'Owner' THEN 0 ELSE 1 END")
            ->orderByRaw("CASE name "
                . "WHEN 'Manager' THEN 0 "
                . "WHEN 'Cashier' THEN 1 "
                . "WHEN 'Inventory Manager' THEN 2 "
                . "WHEN 'Store Manager' THEN 3 "
                . "ELSE 4 END")
            ->orderBy('name')
            ->get();

        return response()->json([
            'data'    => $roles->map(fn (Role $role) => $this->format($role)),
            'message' => 'Success.',
        ]);
    }

    /**
     * GET /roles/{role}
     */
    public function show(Request $request, string $role): JsonResponse
    {
        $r = $this->roleForVendor($request, $role);
        $r->loadCount('users');

        return response()->json([
            'data'    => $this->format($r->load('permissions:id,name')),
            'message' => 'Success.',
        ]);
    }

    /**
     * POST /roles
     */
    public function store(StoreRoleRequest $request): JsonResponse
    {
        $vendor = Vendor::findOrFail($request->user()->vendor_id);

        try {
            $role = $this->roleService->createRole(
                $vendor,
                ['name' => $request->validated('name'), 'description' => $request->validated('description')],
                $request->permissionKeys()
            );
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage(), 'code' => 'role_create_failed'], 422);
        }

        $this->activityLog->log(
            'roles.create',
            $role,
            $request->user(),
            [],
            [
                'name'        => $role->name,
                'description' => $role->description,
                'permissions' => $role->permissions->pluck('name')->all(),
            ]
        );

        return response()->json([
            'data'    => $this->format($role->loadCount('users')),
            'message' => 'Role created.',
        ], 201);
    }

    /**
     * PUT /roles/{role}
     */
    public function update(UpdateRoleRequest $request, string $role): JsonResponse
    {
        $r = $this->roleForVendor($request, $role);

        if ($r->is_protected || $r->isOwner()) {
            return response()->json([
                'message' => 'The Owner role is locked and cannot be modified.',
                'code'    => 'role_protected',
            ], 422);
        }

        $previous = [
            'name'        => $r->name,
            'description' => $r->description,
            'permissions' => $r->permissions->pluck('name')->sort()->values()->all(),
        ];

        try {
            $r = $this->roleService->updateRole(
                $r,
                ['name' => $request->validated('name'), 'description' => $request->validated('description')],
                $request->permissionKeys()
            );
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage(), 'code' => 'role_update_failed'], 422);
        }

        $next = [
            'name'        => $r->name,
            'description' => $r->description,
            'permissions' => $r->permissions->pluck('name')->sort()->values()->all(),
        ];

        $this->activityLog->log('roles.update', $r, $request->user(), $previous, $next);

        return response()->json([
            'data'    => $this->format($r->loadCount('users')),
            'message' => 'Role updated.',
        ]);
    }

    /**
     * DELETE /roles/{role}
     */
    public function destroy(Request $request, string $role): JsonResponse
    {
        $r = $this->roleForVendor($request, $role);

        if ($r->is_protected || $r->isOwner()) {
            return response()->json([
                'message' => 'The Owner role cannot be deleted.',
                'code'    => 'role_protected',
            ], 422);
        }

        if ($r->users()->count() > 0) {
            return response()->json([
                'message' => 'Cannot delete a role that still has employees assigned.',
                'code'    => 'role_in_use',
            ], 422);
        }

        try {
            $this->roleService->deleteRole($r);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage(), 'code' => 'role_delete_failed'], 422);
        }

        $this->activityLog->log(
            'roles.delete',
            $r,
            $request->user(),
            ['name' => $r->name],
            []
        );

        return response()->json(['data' => null, 'message' => 'Role deleted.']);
    }

    /**
     * POST /roles/{role}/clone
     */
    public function clone(CloneRoleRequest $request, string $role): JsonResponse
    {
        $r = $this->roleForVendor($request, $role);

        try {
            $clone = $this->roleService->cloneRole($r, (string) $request->validated('name'));
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage(), 'code' => 'role_clone_failed'], 422);
        }

        $this->activityLog->log(
            'roles.clone',
            $clone,
            $request->user(),
            ['source_role_id' => $r->id, 'source_name' => $r->name],
            ['name' => $clone->name, 'permissions' => $clone->permissions->pluck('name')->all()]
        );

        return response()->json([
            'data'    => $this->format($clone->loadCount('users')),
            'message' => 'Role cloned.',
        ], 201);
    }

    /**
     * Format a role row for API output.
     */
    private function format(Role $role): array
    {
        $permissions = $role->relationLoaded('permissions')
            ? $role->permissions->pluck('name')->values()->all()
            : [];

        return [
            'id'           => $role->id,
            'name'         => $role->name,
            'description'  => $role->description,
            'is_system'    => (bool) $role->is_system,
            'is_protected' => (bool) $role->is_protected,
            'is_owner'     => $role->isOwner(),
            'users_count'  => (int) ($role->users_count ?? 0),
            'permissions'  => $permissions,
            'created_at'   => optional($role->created_at)->toDateTimeString(),
            'updated_at'   => optional($role->updated_at)->toDateTimeString(),
        ];
    }

    private function roleForVendor(Request $request, string $id): Role
    {
        return Role::query()
            ->with('permissions:id,name')
            ->where('vendor_id', $request->user()->vendor_id)
            ->findOrFail($id);
    }
}
