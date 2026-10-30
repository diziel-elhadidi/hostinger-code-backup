<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\User\StoreUserRequest;
use App\Http\Requests\User\UpdateUserRequest;
use App\Models\User;
use App\Services\ActivityLogService;
use App\Services\NotificationService;
use App\Services\PermissionRegistryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class UserController extends Controller
{
    public function __construct(
        private readonly NotificationService $notifications,
        private readonly PermissionRegistryService $permissions,
        private readonly ActivityLogService $activityLog,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $users = User::with(['roles:id,name', 'directPermissions:id,name'])
            ->where('vendor_id', $vendorId)
            ->when($request->search, fn ($q, $s) =>
                $q->where(fn ($q) =>
                    $q->where('name', 'like', "%{$s}%")
                      ->orWhere('email', 'like', "%{$s}%")
                )
            )
            ->orderBy('name')
            ->paginate($request->integer('per_page', 20));

        return response()->json([
            'data'    => $users->map(fn (User $u) => $this->format($u)),
            'meta'    => [
                'current_page' => $users->currentPage(),
                'last_page'    => $users->lastPage(),
                'per_page'     => $users->perPage(),
                'total'        => $users->total(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function store(StoreUserRequest $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;
        $vendor   = app(\App\Models\Vendor::class);
        $limit    = $vendor->userLimit();

        if ($limit !== null) {
            $count = User::where('vendor_id', $vendorId)->count();
            if ($count >= $limit) {
                return response()->json([
                    'message' => "User limit reached ({$count} of {$limit}). Upgrade your plan.",
                    'code'    => 'limit_exceeded',
                ], 422);
            }
        }

        $data = $request->validated();
        $roleIds = $request->roleIds();
        $directKeys = $request->directPermissionKeys();

        /** @var User $user */
        $user = DB::transaction(function () use ($data, $roleIds, $directKeys, $vendorId) {
            $user = User::create([
                'vendor_id' => $vendorId,
                'name'      => $data['name'],
                'email'     => $data['email'],
                'password'  => Hash::make($data['password']),
                'is_active' => $data['is_active'] ?? true,
            ]);

            if (! empty($roleIds)) {
                $user->roles()->sync($roleIds);
            }

            if (! empty($directKeys)) {
                $ids = $this->permissions->resolveIds($directKeys);
                $user->directPermissions()->sync(
                    collect($ids)->mapWithKeys(fn ($id) => [$id => ['granted' => true]])->all()
                );
            }

            return $user;
        });

        $user->load(['roles:id,name', 'directPermissions:id,name']);

        $this->activityLog->log(
            'users.create',
            $user,
            $request->user(),
            [],
            [
                'name'               => $user->name,
                'email'              => $user->email,
                'roles'              => $user->roles->pluck('name')->all(),
                'direct_permissions' => $user->directPermissions->pluck('name')->all(),
            ]
        );

        $primaryRoleName = $user->roles->first()?->name ?? 'Employee';
        $actor = $request->user();
        $recipients = User::where('vendor_id', $vendorId)
            ->where('id', '!=', $user->id)
            ->where('is_active', true)
            ->whereHas('roles', fn ($q) => $q->whereIn('name', ['Owner', 'Manager']))
            ->get();

        foreach ($recipients as $recipient) {
            $this->notifications->notifyUser($recipient->id, 'employee_created', [
                'title'   => 'New employee added',
                'message' => $user->name.' joined as '.$primaryRoleName.' — added by '.$actor->name.'.',
                'data'    => [
                    'user_id'         => $user->id,
                    'user_name'       => $user->name,
                    'user_email'      => $user->email,
                    'role_name'       => $primaryRoleName,
                    'created_by_id'   => $actor->id,
                    'created_by_name' => $actor->name,
                ],
            ]);
        }

        return response()->json([
            'data'    => $this->format($user),
            'message' => 'User created.',
        ], 201);
    }

    public function update(UpdateUserRequest $request, string $user): JsonResponse
    {
        $u = $this->userForVendor($request, $user);
        $data = $request->validated();
        $roleIds = $request->roleIds();
        $directKeys = $request->directPermissionKeys();

        $previous = [
            'name'               => $u->name,
            'email'              => $u->email,
            'is_active'          => (bool) $u->is_active,
            'roles'              => $u->roles->pluck('name')->all(),
            'direct_permissions' => $u->directPermissions->pluck('name')->all(),
        ];

        DB::transaction(function () use ($u, $data, $roleIds, $directKeys) {
            if (isset($data['name']))      $u->name      = $data['name'];
            if (isset($data['email']))     $u->email     = $data['email'];
            if (isset($data['is_active'])) $u->is_active = $data['is_active'];
            if (! empty($data['password'])) $u->password = Hash::make($data['password']);

            $u->save();

            if ($roleIds !== null) {
                $u->roles()->sync($roleIds);
            }

            if ($directKeys !== null) {
                $ids = $this->permissions->resolveIds($directKeys);
                $u->directPermissions()->sync(
                    collect($ids)->mapWithKeys(fn ($id) => [$id => ['granted' => true]])->all()
                );
            }
        });

        $u->forgetPermissionCache();
        $u->load(['roles:id,name', 'directPermissions:id,name']);

        $next = [
            'name'               => $u->name,
            'email'              => $u->email,
            'is_active'          => (bool) $u->is_active,
            'roles'              => $u->roles->pluck('name')->all(),
            'direct_permissions' => $u->directPermissions->pluck('name')->all(),
        ];

        $this->activityLog->log('users.update', $u, $request->user(), $previous, $next);

        return response()->json([
            'data'    => $this->format($u->fresh(['roles:id,name', 'directPermissions:id,name'])),
            'message' => 'User updated.',
        ]);
    }

    public function destroy(Request $request, string $user): JsonResponse
    {
        $u = $this->userForVendor($request, $user);

        if ($u->id === $request->user()->id) {
            return response()->json([
                'message' => 'You cannot delete your own account.',
                'code'    => 'self_delete',
            ], 422);
        }

        // Guard: cannot delete the only Owner of a workspace.
        if ($u->ownsRole()) {
            $remainingOwners = User::query()
                ->where('vendor_id', $u->vendor_id)
                ->where('id', '!=', $u->id)
                ->whereHas('roles', fn ($q) => $q->where('name', 'Owner'))
                ->count();

            if ($remainingOwners === 0) {
                return response()->json([
                    'message' => 'You cannot delete the last Owner of this workspace.',
                    'code'    => 'last_owner',
                ], 422);
            }
        }

        $previous = [
            'name'  => $u->name,
            'email' => $u->email,
            'roles' => $u->roles->pluck('name')->all(),
        ];

        DB::transaction(function () use ($u) {
            $u->roles()->detach();
            $u->directPermissions()->detach();
            $u->delete();
        });

        $this->activityLog->log('users.delete', $u, $request->user(), $previous, []);

        return response()->json(['data' => null, 'message' => 'User deleted.']);
    }

    /**
     * POST /users/{user}/roles
     *
     * Replace the assigned role set for a user (multi-role aware).
     */
    public function syncRoles(Request $request, string $user): JsonResponse
    {
        $u = $this->userForVendor($request, $user);

        $vendorId = $request->user()->vendor_id;
        $validated = $request->validate([
            'role_ids'   => ['required', 'array', 'min:1'],
            'role_ids.*' => ['string', \Illuminate\Validation\Rule::exists('roles', 'id')->where('vendor_id', $vendorId)],
        ]);

        $previousRoles = $u->roles->pluck('name')->all();

        $u->roles()->sync($validated['role_ids']);
        $u->forgetPermissionCache();
        $u->load(['roles:id,name']);

        $this->activityLog->log(
            'users.roles_updated',
            $u,
            $request->user(),
            ['roles' => $previousRoles],
            ['roles' => $u->roles->pluck('name')->all()]
        );

        return response()->json([
            'data'    => $this->format($u->load(['roles:id,name', 'directPermissions:id,name'])),
            'message' => 'Roles updated.',
        ]);
    }

    private function userForVendor(Request $request, string $id): User
    {
        return User::where('vendor_id', $request->user()->vendor_id)
            ->with(['roles:id,name', 'directPermissions:id,name'])
            ->findOrFail($id);
    }

    private function format(User $u): array
    {
        $u->loadMissing(['roles:id,name', 'directPermissions:id,name']);
        $primaryRole = $u->roles->first();

        return [
            'id'                 => $u->id,
            'name'               => $u->name,
            'email'              => $u->email,
            'is_active'          => (bool) $u->is_active,
            'last_login_at'      => $u->last_login_at?->toDateTimeString(),
            'created_at'         => $u->created_at->toDateTimeString(),
            // Backward-compatible field for existing UI consumers
            'role'               => $primaryRole ? ['id' => $primaryRole->id, 'name' => $primaryRole->name] : null,
            'roles'              => $u->roles->map(fn ($r) => ['id' => $r->id, 'name' => $r->name])->values()->all(),
            'direct_permissions' => $u->directPermissions
                ->filter(fn ($p) => (bool) ($p->pivot->granted ?? true))
                ->pluck('name')
                ->values()
                ->all(),
        ];
    }
}
