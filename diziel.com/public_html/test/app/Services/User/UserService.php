<?php

namespace App\Services\User;

use App\Enums\UserType;
use App\Models\User;
use App\Traits\AppliesFilters;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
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
     * @return LengthAwarePaginator Paginated users collection
     */
    public function getAll(?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = User::query();

        // Apply filters
        $this->applyFilters($query);

        // Get only type user (unless filtering by type)
        if (! request()->has('type')) {
            $query->where('type', UserType::User);
        }

        // Eager load driver relationship for consistency
        $query->with(['driver']);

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
            if (in_array($type, ['user', 'driver', 'superAdmin'], true)) {
                $query->where('type', UserType::from($type));
            }
        }

        // Filter by phone (supports partial matching)
        $this->applyLikeFilter($query, 'phone');
    }

    /**
     * Get a single user by ID.
     *
     * @param  int  $id  The user ID
     * @return User The user with relationships loaded
     */
    public function getById(int $id): User
    {
        return User::query()
            ->with(['driver', 'roles']) // Eager load driver and roles relationships for consistency
            ->findOrFail($id);
    }

    /**
     * Create a new user.
     *
     * Creates a user within a database transaction for consistency with other services.
     *
     * @param  array<string, mixed>  $data  User data including name, email, password, type, etc.
     * @param  UploadedFile|null  $photo  Optional photo file
     * @return User The created user
     */
    public function create(array $data, ?UploadedFile $photo = null): User
    {
        return DB::transaction(function () use ($data, $photo) {
            // Handle photo upload if provided
            if ($photo) {
                $data['photo_url'] = $this->storePhoto($photo);
            }

            // Remove photo from data if it's a file (not URL)
            unset($data['photo']);

            // Extract role_ids if present
            $roleIds = $data['role_ids'] ?? [];
            unset($data['role_ids']);

            // Create user
            $user = User::query()->create($data);

            // Assign roles if provided
            if (! empty($roleIds)) {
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

            $user->update($data);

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

        return DB::transaction(function () use ($user) {
            // Delete user photo if exists
            if ($user->photo_url) {
                $this->deletePhoto($user->photo_url);
            }

            return $user->delete();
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
