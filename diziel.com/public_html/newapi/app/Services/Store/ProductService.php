<?php

namespace App\Services\Store;

use App\Models\Product;
use App\Traits\AppliesFilters;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class ProductService
{
    use AppliesFilters;
    use HandlesPagination;

    private const DEFAULT_DISK = 'public';
    private const BASE_PATH = 'products';
    private const MAX_FILE_SIZE = 5242880; // 5MB
    private const ALLOWED_MIME_TYPES = [
        'image/jpeg',
        'image/png',
        'image/jpg',
        'image/gif',
        'image/webp',
    ];

    /**
     * Get all products with pagination (admin).
     */
    public function getAll(?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);
        $query = Product::query()->with(['creator']);
        $this->applyFilters($query);

        return $query->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    private function applyFilters($query): void
    {
        $this->applyLikeFilter($query, 'name_ar');
        $this->applyLikeFilter($query, 'name_en');
        $this->applyExactFilter($query, 'is_active');
        if (request()->filled('min_price')) {
            $query->where('price', '>=', request()->get('min_price'));
        }
        if (request()->filled('max_price')) {
            $query->where('price', '<=', request()->get('max_price'));
        }
    }

    /**
     * Get active products for app (public/user endpoint).
     */
    public function getActiveProducts(): Collection
    {
        return Product::active()
            ->latest()
            ->get();
    }

    /**
     * Get a product by ID.
     */
    public function getById(int $id): Product
    {
        $product = Product::with(['creator'])->find($id);

        if (! $product) {
            throw new \Illuminate\Database\Eloquent\ModelNotFoundException(__('messages.product_not_found'));
        }

        return $product;
    }

    /**
     * Get an active product by ID (for ordering).
     */
    public function getActiveById(int $id): Product
    {
        $product = Product::active()->find($id);

        if (! $product) {
            throw new \Illuminate\Database\Eloquent\ModelNotFoundException(__('messages.product_not_found'));
        }

        return $product;
    }

    /**
     * Create a new product.
     */
    public function create(array $data, ?UploadedFile $image = null): Product
    {
        return DB::transaction(function () use ($data, $image) {
            if ($image) {
                $data['image_url'] = $this->storeImage($image);
            }

            return Product::create($data);
        });
    }

    /**
     * Update a product.
     */
    public function update(Product $product, array $data, ?UploadedFile $image = null): Product
    {
        return DB::transaction(function () use ($product, $data, $image) {
            if ($image) {
                if ($product->image_url) {
                    $this->deleteImage($product->image_url);
                }
                $data['image_url'] = $this->storeImage($image);
            }

            if (isset($data['remove_image']) && $data['remove_image']) {
                if ($product->image_url) {
                    $this->deleteImage($product->image_url);
                }
                $data['image_url'] = null;
                unset($data['remove_image']);
            }

            $product->update($data);
            $product->refresh();

            return $product;
        });
    }

    /**
     * Delete a product.
     */
    public function delete(Product $product): bool
    {
        return DB::transaction(function () use ($product) {
            if ($product->image_url) {
                $this->deleteImage($product->image_url);
            }

            return $product->delete();
        });
    }

    private function storeImage(UploadedFile $file): string
    {
        $this->validateImage($file);
        $folder = self::BASE_PATH;
        $extension = $file->getClientOriginalExtension() ?: $this->getExtensionFromMimeType($file->getMimeType());
        $fileName = Str::uuid().'.'.$extension;

        if (! Storage::disk(self::DEFAULT_DISK)->exists($folder)) {
            Storage::disk(self::DEFAULT_DISK)->makeDirectory($folder);
        }

        $path = $file->storeAs($folder, $fileName, self::DEFAULT_DISK);

        if (! $path) {
            Log::error('Product image upload failed', [
                'folder' => $folder,
                'fileName' => $fileName,
            ]);
            throw new \RuntimeException(__('messages.product_image_upload_failed'));
        }

        if (! Storage::disk(self::DEFAULT_DISK)->exists($path)) {
            throw new \RuntimeException(__('messages.product_image_upload_failed'));
        }

        return $path;
    }

    private function deleteImage(string $imagePath): void
    {
        if (Storage::disk(self::DEFAULT_DISK)->exists($imagePath)) {
            Storage::disk(self::DEFAULT_DISK)->delete($imagePath);
        }
    }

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
