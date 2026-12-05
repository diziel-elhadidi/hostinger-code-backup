<?php

namespace App\Services\User;

use App\Enums\User\IdVerificationStatus;
use App\Enums\UserType;
use App\Models\User;
use App\Traits\AppliesFilters;
use App\Support\DuplicateDatabaseEntryMapper;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class UserService
{
    use AppliesFilters;
    use HandlesPagination;

    /**
     * Default disk for storing user photos.
     */
    private const DEFAULT_DISK = 'public';

    /**
     * Base path for user photos.
     */
    private const BASE_PATH = 'users';

    /**
     * Maximum file size in bytes (5MB).
     */
    private const MAX_FILE_SIZE = 5242880;

    /**
     * Allowed mime types for photos.
     */
    private const ALLOWED_MIME_TYPES = [
        'image/jpeg',
        'image/png',
        'image/jpg',
        'image/gif',
        'image/webp',
    ];

    /**
     * Get all users with pagination and filtering.
     *
     * Eager loads relationships for consistency with other services.
     * Currently UserResource doesn't access relationships, but this ensures
     * consistency and prevents N+1 queries if relationships are added later.
     *
     * Supports filtering by:
     * - name: Search in user name
     * - email: Search in user email
     * - type: Filter by user type
     * - phone: Search in user phone
     *
     * Supports pagination parameters:
     * - page: Page number (default: 1)
     * - per_page: Items per page (default: 15)
     * - limit: Alias for per_page (for frontend compatibility)
     *
     * @param  int|null  $perPage  Number of users per page (default: 15, can be overridden by request)
     * @param  int|null  $organizationId  When set (TenantAdmin), filter users by organization
     * @return LengthAwarePaginator Paginated users collection
     */
    public function getAll(?int $perPage = null, ?int $organizationId = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = User::query();

        if ($organizationId !== null) {
            $query->forOrganization($organizationId);
        }

        // Apply filters
        $this->applyFilters($query);

        // Get only type user (unless filtering by type)
        if (! request()->has('type')) {
            $query->where('type', UserType::User);
        }

        // Eager load driver relationship for consistency
        $query->with(['driver', 'idVerifier:id,name,email']);

        // Apply sorting
        $query->latest();

        return $query->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Apply filters to the query.
     *
     * @param  \Illuminate\Database\Eloquent\Builder  $query
     */
    private function applyFilters($query): void
    {
        // Filter by name (supports partial matching and multiple keys)
        $this->applyLikeFilterWithMultipleKeys($query, 'name', ['name', 'name1']);

        // Filter by email (supports partial matching)
        $this->applyLikeFilter($query, 'email');

        // Filter by type
        if (request()->filled('type')) {
            $type = request()->get('type');
            if (in_array($type, ['user', 'driver', 'superAdmin', 'tenantAdmin', 'admin'], true)) {
                $query->where('type', UserType::from($type));
            }
        }

        // Filter by phone (supports partial matching)
        $this->applyLikeFilter($query, 'phone');

        if (request()->filled('id_verification_status')) {
            $status = (string) request()->get('id_verification_status');
            if (in_array($status, ['not_submitted', 'pending', 'verified', 'rejected'], true)) {
                $query->where('id_verification_status', $status);
            }
        }
    }

    /**
     * Get a single user by ID.
     *
     * @param  int  $id  The user ID
     * @param  int|null  $organizationId  When set (TenantAdmin), ensure user belongs to organization
     * @return User The user with relationships loaded
     */
    public function getById(int $id, ?int $organizationId = null): User
    {
        $query = User::query()->with(['driver', 'roles', 'idVerifier:id,name,email']);

        if ($organizationId !== null) {
            $query->forOrganization($organizationId);
        }

        return $query->findOrFail($id);
    }

    /**
     * Create a new user.
     *
     * Creates a user within a database transaction for consistency with other services.
     *
     * @param  array<string, mixed>  $data  User data including name, email, password, type, etc.
     * @param  UploadedFile|null  $photo  Optional photo file
     * @param  int|null  $organizationId  When set (TenantAdmin), assign user to organization
     * @return User The created user
     */
    public function create(array $data, ?UploadedFile $photo = null, ?int $organizationId = null): User
    {
        return DB::transaction(function () use ($data, $photo, $organizationId) {
            // Handle photo upload if provided
            if ($photo) {
                $data['photo_url'] = $this->storePhoto($photo);
            }

            // Remove photo from data if it's a file (not URL)
            unset($data['photo']);

            // Extract role_ids if present
            $roleIds = $data['role_ids'] ?? [];
            unset($data['role_ids']);

            if ($organizationId !== null) {
                $data['organization_id'] = $organizationId;
            }

            $rawType = $data['type'] ?? null;
            $resolvedType = $rawType instanceof UserType
                ? $rawType
                : (is_string($rawType) ? UserType::tryFrom($rawType) : null);
            if ($resolvedType === UserType::User) {
                $data['id_verification_status'] = IdVerificationStatus::Verified;
            }

            // Create user
            $user = User::query()->create($data);

            // Assign roles if provided
            if (! empty($roleIds)) {
                if ($organizationId !== null) {
                    $foreignRoles = \App\Models\Role::whereIn('id', $roleIds)
                        ->where(function ($q) use ($organizationId) {
                            $q->where('organization_id', '!=', $organizationId)
                                ->orWhereNull('organization_id');
                        })
                        ->exists();
                    if ($foreignRoles) {
                        throw new \Illuminate\Http\Exceptions\HttpResponseException(
                            response()->json([
                                'success' => false,
                                'message' => trans('messages.forbidden'),
                                'errors' => ['role_ids' => [trans('messages.forbidden')]],
                            ], 422)
                        );
                    }
                }

                // Check if all roles are active
                $inactiveRoles = \App\Models\Role::whereIn('id', $roleIds)
                    ->where('is_active', false)
                    ->pluck('name');

                if ($inactiveRoles->isNotEmpty()) {
                    $rolesList = $inactiveRoles->join(', ');
                    throw new \Illuminate\Http\Exceptions\HttpResponseException(
                        response()->json([
                            'success' => false,
                            'message' => trans('messages.cannot_assign_inactive_roles', ['roles' => $rolesList]),
                            'errors' => [
                                'role_ids' => [trans('messages.cannot_assign_inactive_roles', ['roles' => $rolesList])],
                            ],
                        ], 422)
                    );
                }

                $user->syncRoles($roleIds);
            }

            // Load roles relationship
            $user->load('roles');

            return $user;
        });
    }

    /**
     * Update an existing user.
     *
     * Updates user data within a database transaction for consistency.
     *
     * @param  User  $user  The user to update
     * @param  array<string, mixed>  $data  Updated user data
     * @param  UploadedFile|null  $photo  Optional photo file
     * @return User The updated user
     */
    public function update(User $user, array $data, ?UploadedFile $photo = null): User
    {
        return DB::transaction(function () use ($user, $data, $photo) {
            // Handle photo upload if provided
            if ($photo) {
                // Delete old photo if exists
                if ($user->photo_url) {
                    $this->deletePhoto($user->photo_url);
                }
                $data['photo_url'] = $this->storePhoto($photo);

                // Log the photo URL being saved
                Log::info('Photo URL being saved', [
                    'photo_url' => $data['photo_url'],
                    'user_id' => $user->id,
                ]);
            } elseif (isset($data['remove_photo']) && $data['remove_photo']) {
                // Remove photo if requested and no new photo provided
                if ($user->photo_url) {
                    $this->deletePhoto($user->photo_url);
                }
                $data['photo_url'] = null;
            }

            // Remove photo and remove_photo from data
            unset($data['photo'], $data['remove_photo']);

            // Handle ID verification status changes
            if (isset($data['id_verification_status'])) {
                $newStatus = $data['id_verification_status'] instanceof IdVerificationStatus
                    ? $data['id_verification_status']
                    : IdVerificationStatus::tryFrom($data['id_verification_status']);

                if ($newStatus === IdVerificationStatus::Verified) {
                    $data['id_verified_at'] = now();
                    $data['id_verified_by'] = auth()->id();
                    $data['id_rejection_reason'] = null;
                } elseif ($newStatus === IdVerificationStatus::Rejected) {
                    $data['id_verified_at'] = null;
                    $data['id_verified_by'] = null;
                    // id_rejection_reason should already be in $data if provided
                }
            }

            try {
                $user->update($data);
            } catch (QueryException $e) {
                $mapped = DuplicateDatabaseEntryMapper::toValidationException($e);
                if ($mapped !== null) {
                    throw $mapped;
                }
                throw $e;
            }

            // Refresh the user to get the latest data including photo_url
            $user->refresh();

            return $user;
        });
    }

    /**
     * Delete a user.
     *
     * Deletes a user within a database transaction for consistency.
     * Prevents deletion of super admin users.
     *
     * @param  User  $user  The user to delete
     * @return bool True if deletion was successful
     *
     * @throws \Illuminate\Http\Exceptions\HttpResponseException If attempting to delete super admin
     */
    /**
     * Block (soft-delete) a user.
     *
     * Sets blocked_by to track who performed the block, then soft-deletes.
     * Files are preserved so they can be restored if unblocked.
     * Prevents blocking super admin users.
     *
     * @param  User  $user  The user to block
     * @return bool True if blocking was successful
     *
     * @throws \Illuminate\Http\Exceptions\HttpResponseException If attempting to block super admin
     */
    public function delete(User $user): bool
    {
        // Prevent deleting super admin
        if ($user->isSuperAdmin()) {
            throw new \Illuminate\Http\Exceptions\HttpResponseException(
                response()->json([
                    'success' => false,
                    'message' => trans('messages.cannot_delete_super_admin'),
                    'data' => null,
                ], 422)
            );
        }

        if ($user->trashed()) {
            throw new \Illuminate\Http\Exceptions\HttpResponseException(
                response()->json([
                    'success' => false,
                    'message' => trans('messages.user_already_blocked'),
                    'errors' => ['user' => [trans('messages.user_already_blocked')]],
                ], 422)
            );
        }

        return DB::transaction(function () use ($user) {
            $user->blocked_by = auth()->id();
            $user->save();

            return $user->delete();
        });
    }

    /**
     * Unblock (restore) a soft-deleted user.
     *
     * If the user was blocked by a platform-level SuperAdmin (organization_id = null),
     * only a SuperAdmin can unblock. Organization staff cannot unblock users
     * that were blocked by the platform SuperAdmin.
     *
     * @param  User  $user  The user to unblock (must be trashed)
     * @return User The restored user
     *
     * @throws \Illuminate\Http\Exceptions\HttpResponseException If not authorized or user is not blocked
     */
    public function restore(User $user): User
    {
        if (! $user->trashed()) {
            throw new \Illuminate\Http\Exceptions\HttpResponseException(
                response()->json([
                    'success' => false,
                    'message' => trans('messages.user_not_blocked'),
                    'errors' => ['user' => [trans('messages.user_not_blocked')]],
                ], 422)
            );
        }

        $caller = auth()->user();

        // If blocked by a platform SuperAdmin, only SuperAdmins can unblock
        if (! $caller->isSuperAdmin() && $user->wasBlockedBySuperAdmin()) {
            throw new \Illuminate\Http\Exceptions\HttpResponseException(
                response()->json([
                    'success' => false,
                    'message' => trans('messages.cannot_unblock_blocked_by_superadmin'),
                    'data' => null,
                ], 403)
            );
        }

        return DB::transaction(function () use ($user) {
            $user->restore();
            $user->update(['blocked_by' => null]);

            return $user->refresh();
        });
    }

    /**
     * Store photo and return the URL path.
     */
    private function storePhoto(UploadedFile $file): string
    {
        // Validate file
        $this->validatePhoto($file);

        $folder = self::BASE_PATH;
        $extension = $file->getClientOriginalExtension() ?: $this->getExtensionFromMimeType($file->getMimeType());
        $fileName = Str::uuid().'.'.$extension;

        // Ensure the directory exists
        if (! Storage::disk(self::DEFAULT_DISK)->exists($folder)) {
            Storage::disk(self::DEFAULT_DISK)->makeDirectory($folder);
        }

        $path = $file->storeAs($folder, $fileName, self::DEFAULT_DISK);

        if (! $path) {
            Log::error('Photo upload failed', [
                'folder' => $folder,
                'fileName' => $fileName,
                'disk' => self::DEFAULT_DISK,
            ]);
            throw new \RuntimeException(trans('messages.photo_upload_failed'));
        }

        // Verify file was actually saved
        if (! Storage::disk(self::DEFAULT_DISK)->exists($path)) {
            Log::error('Photo file not found after upload', [
                'path' => $path,
                'disk' => self::DEFAULT_DISK,
            ]);
            throw new \RuntimeException(trans('messages.photo_upload_failed'));
        }

        // Return relative path (e.g., "users/filename.png")
        // The path from storeAs is already relative to the storage disk root
        return $path;
    }

    /**
     * Delete photo from storage.
     */
    private function deletePhoto(string $photoPath): void
    {
        try {
            // Handle both relative paths and full URLs
            $path = $photoPath;

            // If it's a full URL, extract the path
            if (filter_var($photoPath, FILTER_VALIDATE_URL)) {
                $parsedUrl = parse_url($photoPath);
                if (isset($parsedUrl['path'])) {
                    $path = ltrim($parsedUrl['path'], '/');
                    // Remove 'storage/' prefix if present
                    $path = preg_replace('#^storage/#', '', $path);
                }
            } else {
                // It's already a relative path, just ensure it doesn't have leading slash
                $path = ltrim($photoPath, '/');
            }

            // Check if file exists and delete
            if (Storage::disk(self::DEFAULT_DISK)->exists($path)) {
                Storage::disk(self::DEFAULT_DISK)->delete($path);
            }
        } catch (\Exception $e) {
            // Log error but don't throw - photo deletion failure shouldn't break the operation
            Log::warning('Failed to delete photo', [
                'path' => $photoPath,
                'error' => $e->getMessage(),
            ]);
        }
    }

    /**
     * Get file extension from mime type as fallback.
     */
    private function getExtensionFromMimeType(string $mimeType): string
    {
        return match ($mimeType) {
            'image/jpeg', 'image/jpg' => 'jpg',
            'image/png' => 'png',
            'image/gif' => 'gif',
            'image/webp' => 'webp',
            default => 'jpg',
        };
    }

    /**
     * Paginate users with type `admin` for one organization.
     *
     * @param  string  $status  all (default): active + soft-deleted; active: not trashed; blocked: only trashed
     */
    public function paginateOrganizationAdmins(
        int $organizationId,
        int $perPage,
        int $page,
        string $status = 'all',
        ?string $search = null
    ): LengthAwarePaginator {
        $query = User::query()
            ->where('type', UserType::Admin)
            ->where('organization_id', $organizationId)
            ->with('roles');

        match ($status) {
            'blocked' => $query->onlyTrashed(),
            'all' => $query->withTrashed(),
            default => null,
        };

        if ($search !== null && $search !== '') {
            $term = '%'.$search.'%';
            $query->where(function ($q) use ($term) {
                $q->where('name', 'like', $term)
                    ->orWhere('email', 'like', $term)
                    ->orWhere('phone', 'like', $term);
            });
        }

        return $query->orderByDesc('id')->paginate($perPage, ['*'], 'page', $page);
    }

    /**
     * Validate uploaded photo file.
     */
    private function validatePhoto(UploadedFile $file): void
    {
        if ($file->getSize() > self::MAX_FILE_SIZE) {
            throw new \Illuminate\Validation\ValidationException(
                validator([], []),
                ['photo' => [trans('validation.photo_file_size_exceeded', ['max' => '5MB'])]]
            );
        }

        if (! in_array($file->getMimeType(), self::ALLOWED_MIME_TYPES, true)) {
            throw new \Illuminate\Validation\ValidationException(
                validator([], []),
                ['photo' => [trans('validation.photo_file_type_not_allowed')]]
            );
        }
    }
}
