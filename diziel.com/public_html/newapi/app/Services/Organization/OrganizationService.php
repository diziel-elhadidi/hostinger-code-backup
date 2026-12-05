<?php

namespace App\Services\Organization;

use App\Enums\UserType;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class OrganizationService
{
    private const BASE_PATH = 'organizations';

    public function __construct(
        private readonly OrganizationRolesPermissionsBootstrapService $rolesPermissionsBootstrap
    ) {}

    /**
     * Get paginated organizations with filters.
     */
    public function getAll(array $filters = [], ?int $perPage = 15)
    {
        $query = Organization::with(['governorate', 'tenantAdmin'])
            ->orderBy('created_at', 'desc');

        if (! empty($filters['type'])) {
            $query->where('type', $filters['type']);
        }

        if (isset($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (! empty($filters['search'])) {
            $search = $filters['search'];
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }

        return $query->paginate($perPage);
    }

    /**
     * Get organization by ID.
     */
    public function getById(int $id): Organization
    {
        $organization = Organization::with(['governorate', 'tenantAdmin'])->find($id);

        if (! $organization) {
            throw new \Illuminate\Database\Eloquent\ModelNotFoundException(trans('messages.organization_not_found'));
        }

        return $organization;
    }

    /**
     * Create organization and tenant admin user.
     */
    public function create(array $data, array $files = []): Organization
    {
        return DB::transaction(function () use ($data, $files) {
            unset($data['password_confirmation']);

            $organization = Organization::create($data);

            $fileData = $this->handleFileUploads([], $files, $organization);
            if (! empty($fileData)) {
                $organization->update($fileData);
            }

            $tenantAdmin = $this->createTenantAdminUser($organization);
            $this->rolesPermissionsBootstrap->bootstrap($organization, $tenantAdmin);

            return $organization->load(['governorate', 'tenantAdmin']);
        });
    }

    /**
     * Update organization.
     */
    public function update(Organization $organization, array $data, array $files = []): Organization
    {
        return DB::transaction(function () use ($organization, $data, $files) {
            $data = $this->handleFileUploads($data, $files, $organization);

            if (! empty($data['password'])) {
                unset($data['password_confirmation']);
            } else {
                unset($data['password'], $data['password_confirmation']);
            }

            $organization->update($data);

            if (! empty($data['password'])) {
                $organization->tenantAdmin?->update(['password' => $data['password']]);
            }

            return $organization->fresh(['governorate', 'tenantAdmin']);
        });
    }

    /**
     * Delete organization.
     */
    public function delete(Organization $organization): bool
    {
        return DB::transaction(function () use ($organization) {
            $this->deleteOrganizationFiles($organization);

            $organization->tenantAdmin?->delete();

            return $organization->delete();
        });
    }

    /**
     * Create tenant admin user for organization.
     */
    private function createTenantAdminUser(Organization $organization): User
    {
        return User::create([
            'name' => 'مدير - '.$organization->name,
            'email' => $organization->email,
            'phone' => $organization->phone,
            'password' => $organization->password,
            'type' => UserType::TenantAdmin,
            'organization_id' => $organization->id,
        ]);
    }

    /**
     * Handle file uploads for organization documents.
     */
    private function handleFileUploads(array $data, array $files, ?Organization $organization): array
    {
        $paths = [
            'id_card_image',
            'utility_receipt',
            'commercial_register',
            'tax_card',
        ];

        $basePath = $organization
            ? self::BASE_PATH.'/'.$organization->id
            : self::BASE_PATH.'/temp';

        foreach ($paths as $field) {
            if (isset($files[$field]) && $files[$field] instanceof UploadedFile) {
                if ($organization && $organization->$field) {
                    Storage::disk('public')->delete($organization->$field);
                }
                $data[$field] = $this->storeFile($files[$field], $basePath);
            }
        }

        return $data;
    }

    /**
     * Store uploaded file.
     */
    private function storeFile(UploadedFile $file, string $basePath): string
    {
        $extension = $file->getClientOriginalExtension() ?: 'pdf';
        $fileName = Str::uuid().'.'.$extension;

        if (! Storage::disk('public')->exists($basePath)) {
            Storage::disk('public')->makeDirectory($basePath);
        }

        return $file->storeAs($basePath, $fileName, 'public');
    }

    /**
     * Delete organization document files.
     */
    private function deleteOrganizationFiles(Organization $organization): void
    {
        $paths = [
            $organization->id_card_image,
            $organization->utility_receipt,
            $organization->commercial_register,
            $organization->tax_card,
        ];

        foreach ($paths as $path) {
            if ($path && Storage::disk('public')->exists($path)) {
                Storage::disk('public')->delete($path);
            }
        }
    }
}
