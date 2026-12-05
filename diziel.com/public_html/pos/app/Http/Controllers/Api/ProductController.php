<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Product\StoreProductRequest;
use App\Http\Requests\Product\UpdateProductRequest;
use App\Http\Resources\ProductResource;
use App\Models\Product;
use App\Services\ActivityLogService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class ProductController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $vendorId = $request->user()->vendor_id;

        $products = Product::with('category')
            ->where('vendor_id', $vendorId)
            ->when($request->category_id, fn ($q) => $q->where('category_id', $request->category_id))
            ->when($request->search, function ($q, $search) {
                $q->where(function ($q) use ($search) {
                    $q->where('name', 'like', "%{$search}%")
                      ->orWhere('sku', $search)
                      ->orWhere('barcode', $search);
                });
            })
            ->when($request->boolean('active_only'), fn ($q) => $q->where('is_active', true))
            ->when($request->warehouse_id, function ($q, $warehouseId) {
                // Inject available_qty (on_hand - reserved) for the given warehouse as a computed column.
                // The index on (warehouse_id, product_id) makes this subquery fast.
                $q->selectRaw('products.*, COALESCE((
                    SELECT on_hand_qty - reserved_qty
                    FROM inventory_balances
                    WHERE product_id = products.id
                      AND warehouse_id = ?
                    LIMIT 1
                ), NULL) as available_qty', [$warehouseId]);
            })
            ->orderBy('name')
            ->paginate($request->integer('per_page', 20));

        return ProductResource::collection($products);
    }

    public function show(Request $request, string $product): ProductResource|JsonResponse
    {
        $product = Product::with('category')
            ->where('vendor_id', $request->user()->vendor_id)
            ->find($product);

        if (! $product) {
            return response()->json(['message' => 'Product not found.', 'code' => 'not_found'], 404);
        }

        return new ProductResource($product);
    }

    public function store(StoreProductRequest $request): ProductResource|\Illuminate\Http\JsonResponse
    {
        $vendor = app(\App\Models\Vendor::class);
        $limit  = $vendor->productLimit();

        if ($limit !== null) {
            $count = Product::where('vendor_id', $request->user()->vendor_id)->count();
            if ($count >= $limit) {
                return response()->json([
                    'message' => "Product limit reached ({$count} of {$limit}). Upgrade your plan to add more products.",
                    'code'    => 'limit_exceeded',
                ], 422);
            }
        }

        $data = array_merge($request->validated(), ['vendor_id' => $request->user()->vendor_id]);
        unset($data['image']);

        if (empty($data['sku'])) {
            $data['sku'] = $this->uniqueSku($data['vendor_id']);
        }

        if (($data['unit'] ?? null) === null || $data['unit'] === '') {
            $data['unit'] = 'piece';
        }

        if (array_key_exists('is_published', $data)) {
            $data['is_online'] = (bool) $data['is_published'];
        }

        $product = Product::create($data);

        if ($request->hasFile('image')) {
            $ext = strtolower($request->file('image')->getClientOriginalExtension() ?: 'png');
            $ext = in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true) ? $ext : 'png';
            $path = $request->file('image')->storeAs(
                'product-images/'.$request->user()->vendor_id,
                $product->id.'.'.$ext,
                'public'
            );
            $product->image = $path;
            $product->save();
        }

        return new ProductResource($product->load('category'));
    }

    private function uniqueSku(string $vendorId): string
    {
        for ($i = 0; $i < 12; $i++) {
            $sku = 'P-'.strtoupper(Str::random(10));
            if (! Product::where('vendor_id', $vendorId)->where('sku', $sku)->exists()) {
                return $sku;
            }
        }

        return 'P-'.Str::ulid();
    }

    public function update(UpdateProductRequest $request, string $product): ProductResource|JsonResponse
    {
        $product = Product::where('vendor_id', $request->user()->vendor_id)->find($product);

        if (! $product) {
            return response()->json(['message' => 'Product not found.', 'code' => 'not_found'], 404);
        }

        $validated = $request->validated();
        $old = $product->only(array_keys($validated));

        unset($validated['image']);

        if (array_key_exists('is_published', $validated)) {
            $validated['is_online'] = (bool) $validated['is_published'];
        }

        $product->update($validated);

        if ($request->hasFile('image')) {
            $this->deleteStoredImage($product->getOriginal('image'));
            $ext = strtolower($request->file('image')->getClientOriginalExtension() ?: 'png');
            $ext = in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true) ? $ext : 'png';
            $path = $request->file('image')->storeAs(
                'product-images/'.$request->user()->vendor_id,
                $product->id.'.'.$ext,
                'public'
            );
            $product->image = $path;
            $product->save();
        }
        app(ActivityLogService::class)->log('products.update', $product, $request->user(), $old, $product->getChanges());

        return new ProductResource($product->load('category'));
    }

    public function destroy(Request $request, string $product): JsonResponse
    {
        $product = Product::where('vendor_id', $request->user()->vendor_id)->find($product);

        if (! $product) {
            return response()->json(['message' => 'Product not found.', 'code' => 'not_found'], 404);
        }

        $this->deleteStoredImage($product->image);
        $product->delete();

        return response()->json(['data' => null, 'message' => 'Product deleted.']);
    }

    private function deleteStoredImage(?string $path): void
    {
        if (! is_string($path) || $path === '') {
            return;
        }
        if (! str_starts_with($path, 'product-images/')) {
            return;
        }
        Storage::disk('public')->delete($path);
    }
}
