<?php

namespace App\Services\Ad;

use App\Models\Ad;
use App\Traits\AppliesFilters;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class AdService
{
    use AppliesFilters;
    use HandlesPagination;

    /**
     * Default disk for storing ad images.
     */
    private const DEFAULT_DISK = 'public';

    /**
     * Base path for ad images.
     */
    private const BASE_PATH = 'ads';

    /**
     * Maximum file size in bytes (5MB).
     */
    private const MAX_FILE_SIZE = 5242880;

    /**
     * Allowed mime types for images.
     */
    private const ALLOWED_MIME_TYPES = [
        'image/jpeg',
        'image/png',
        'image/jpg',
        'image/gif',
        'image/webp',
    ];

    /**
     * Get all ads with pagination (admin).
     *
     * @param  int|null  $organizationId  When set (TenantAdmin), filter ads by organization
     */
    public function getAll(?int $perPage = null, ?int $organizationId = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = Ad::query()->with(['creator']);

        if ($organizationId !== null) {
            $query->forOrganizationOrPlatform($organizationId);
        }

        // Apply filters
        $this->applyFilters($query);

        return $query->ordered()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Apply filters to the query.
     */
    private function applyFilters($query): void
    {
        $this->applyLikeFilter($query, 'title_ar');
        $this->applyLikeFilter($query, 'title_en');
        $this->applyExactFilter($query, 'is_active');
        
        // Date range filters
        if (request()->has('valid_from')) {
            $query->where('valid_from', '>=', request()->get('valid_from'));
        }
        if (request()->has('valid_until')) {
            $query->where('valid_until', '<=', request()->get('valid_until'));
        }
    }

    /**
     * Get active ads (public endpoint).
     */
    public function getActiveAds(): Collection
    {
        return Ad::valid()
            ->ordered()
            ->get();
    }

    /**
     * Get an ad by ID.
     */
    public function getById(int $id): Ad
    {
        $ad = Ad::with(['creator'])->find($id);

        if (! $ad) {
            throw new \Illuminate\Database\Eloquent\ModelNotFoundException(trans('messages.ad_not_found'));
        }

        return $ad;
    }

    /**
     * Create a new ad.
     */
    public function create(array $data, ?UploadedFile $image = null): Ad
    {
        return DB::transaction(function () use ($data, $image) {
            // Handle image upload if present
            if ($image) {
                $data['image_url'] = $this->storeImage($image);
            }

            return Ad::create($data);
        });
    }

    /**
     * Update an ad.
     */
    public function update(Ad $ad, array $data, ?UploadedFile $image = null): Ad
    {
        return DB::transaction(function () use ($ad, $data, $image) {
            // Handle image upload if present
            if ($image) {
                // Delete old image if exists
                if ($ad->image_url) {
                    $this->deleteImage($ad->image_url);
                }
                $data['image_url'] = $this->storeImage($image);
            }

            // Handle image removal
            if (isset($data['remove_image']) && $data['remove_image']) {
                if ($ad->image_url) {
                    $this->deleteImage($ad->image_url);
                }
                $data['image_url'] = null;
                unset($data['remove_image']);
            }

            $ad->update($data);
            $ad->refresh();

            return $ad;
        });
    }

    /**
     * Delete an ad.
     */
    public function delete(Ad $ad): bool
    {
        return DB::transaction(function () use ($ad) {
            // Delete image if exists
            if ($ad->image_url) {
                $this->deleteImage($ad->image_url);
            }

            return $ad->delete();
        });
    }

    /**
     * Store image and return the URL path.
     */
    private function storeImage(UploadedFile $file): string
    {
        // Validate file
        $this->validateImage($file);

        $folder = self::BASE_PATH;
        $extension = $file->getClientOriginalExtension() ?: $this->getExtensionFromMimeType($file->getMimeType());
        $fileName = Str::uuid().'.'.$extension;

        // Ensure the directory exists
        if (! Storage::disk(self::DEFAULT_DISK)->exists($folder)) {
            Storage::disk(self::DEFAULT_DISK)->makeDirectory($folder);
        }

        $path = $file->storeAs($folder, $fileName, self::DEFAULT_DISK);

        if (! $path) {
            Log::error('Ad image upload failed', [
                'folder' => $folder,
                'fileName' => $fileName,
                'disk' => self::DEFAULT_DISK,
            ]);
            throw new \RuntimeException(trans('messages.ad_image_upload_failed'));
        }

        // Verify file was actually saved
        if (! Storage::disk(self::DEFAULT_DISK)->exists($path)) {
            Log::error('Ad image file not found after upload', [
                'path' => $path,
                'disk' => self::DEFAULT_DISK,
            ]);
            throw new \RuntimeException(trans('messages.ad_image_upload_failed'));
        }

        // Return relative path (e.g., "ads/filename.png")
        return $path;
    }

    /**
     * Delete image from storage.
     */
    private function deleteImage(string $imagePath): void
    {
        if (Storage::disk(self::DEFAULT_DISK)->exists($imagePath)) {
            Storage::disk(self::DEFAULT_DISK)->delete($imagePath);
        }
    }

    /**
     * Validate uploaded image.
     */
    private function validateImage(UploadedFile $file): void
    {
        if ($file->getSize() > self::MAX_FILE_SIZE) {
            throw new \Illuminate\Validation\ValidationException(
                validator([], []),
                ['image' => [trans('validation.image_size_exceeded', ['max' => '5MB'])]]
            );
        }

        if (! in_array($file->getMimeType(), self::ALLOWED_MIME_TYPES, true)) {
            throw new \Illuminate\Validation\ValidationException(
                validator([], []),
                ['image' => [trans('validation.image_type_not_allowed')]]
            );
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
}

