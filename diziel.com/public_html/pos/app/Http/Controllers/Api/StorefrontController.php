<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\Product;
use App\Models\Vendor;
use App\Support\StoreThemes;
use App\Services\StorefrontOrderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class StorefrontController extends Controller
{
    public function __construct(private readonly StorefrontOrderService $orderService) {}

    /** GET /store/{vendorSlug} — store info + branding */
    public function show(string $vendorSlug): JsonResponse
    {
        $vendor = $this->resolveVendor($vendorSlug);

        return response()->json([
            'data' => $this->vendorPayload($vendor),
        ]);
    }

    /** GET /store/{vendorSlug}/products */
    public function products(Request $request, string $vendorSlug): JsonResponse
    {
        $vendor = $this->resolveVendor($vendorSlug);

        $filters = $request->validate([
            'category_id' => ['nullable', 'string'],
            'search'      => ['nullable', 'string', 'max:100'],
            'page'        => ['nullable', 'integer', 'min:1'],
            'per_page'    => ['nullable', 'integer', 'min:1', 'max:60'],
        ]);

        $products = Product::with([
                'category:id,name',
                'images:id,product_id,path,alt,sort_order',
                // Only id+product_id+is_required needed to compute has_required_options
                'options:id,product_id,is_required',
            ])
            ->where('vendor_id', $vendor->id)
            ->where('is_active', true)
            ->where('is_published', true)
            ->where('is_online', true)
            ->when($filters['category_id'] ?? null, fn ($q, $v) => $q->where('category_id', $v))
            ->when($filters['search'] ?? null, fn ($q, $s) =>
                $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")
                    ->orWhere('description', 'like', "%{$s}%"))
            )
            ->orderBy('name')
            ->paginate($filters['per_page'] ?? 24, ['*'], 'page', $filters['page'] ?? 1);

        return response()->json([
            'data' => $products->map(fn ($p) => $this->productPayload($p)),
            'meta' => [
                'current_page' => $products->currentPage(),
                'per_page'     => $products->perPage(),
                'total'        => $products->total(),
                'last_page'    => $products->lastPage(),
            ],
        ]);
    }

    /** GET /store/{vendorSlug}/products/{productId} */
    public function product(string $vendorSlug, string $productId): JsonResponse
    {
        $vendor = $this->resolveVendor($vendorSlug);

        $product = Product::with(['category:id,name', 'images', 'options.values'])
            ->where('vendor_id', $vendor->id)
            ->where('is_active', true)
            ->where('is_published', true)
            ->where('is_online', true)
            ->find($productId);

        if (! $product) {
            return response()->json(['message' => 'Product not found.'], 404);
        }

        return response()->json(['data' => $this->productPayload($product, true)]);
    }

    /** GET /store/{vendorSlug}/categories */
    public function categories(string $vendorSlug): JsonResponse
    {
        $vendor = $this->resolveVendor($vendorSlug);

        $cats = \App\Models\Category::where('vendor_id', $vendor->id)
            ->whereHas('products', fn ($q) =>
                $q->where('is_active', true)->where('is_published', true)->where('is_online', true)
            )
            ->orderBy('name')
            ->get(['id', 'name']);

        return response()->json(['data' => $cats]);
    }

    /** POST /store/{vendorSlug}/orders */
    public function placeOrder(Request $request, string $vendorSlug): JsonResponse
    {
        $vendor = $this->resolveVendor($vendorSlug);

        $data = $request->validate([
            'customer_name'              => ['required', 'string', 'max:191'],
            'customer_phone'             => ['required', 'string', 'max:50'],
            'customer_email'             => ['nullable', 'email', 'max:191'],
            'shipping_address'           => ['nullable', 'string', 'max:500'],
            'note'                       => ['nullable', 'string', 'max:500'],
            'items'                      => ['required', 'array', 'min:1'],
            'items.*.product_id'         => ['required', 'string'],
            'items.*.quantity'           => ['required', 'numeric', 'min:1'],
            'items.*.option_value_ids'   => ['sometimes', 'array'],
            'items.*.option_value_ids.*' => ['string'],
            'items.*.variant_id'         => ['sometimes', 'nullable', 'string'],
        ]);

        $order = $this->orderService->placeOrder($data, $vendor);

        return response()->json([
            'data' => [
                'reference'    => $order->reference,
                'total'        => (float) $order->total,
                'status'       => $order->status,
                'fulfillment'  => $order->fulfillment_status,
                'items_count'  => $order->items->count(),
                'created_at'   => $order->created_at?->toDateTimeString(),
            ],
            'message' => 'Order placed successfully.',
        ], 201);
    }

    /** GET /store/{vendorSlug}/page/home — homepage layout_json */
    public function homepageLayout(string $vendorSlug): JsonResponse
    {
        $vendor = $this->resolveVendor($vendorSlug);

        $page = \App\Models\VendorPage::where('vendor_id', $vendor->id)
            ->where('page_key', 'home')
            ->first();

        return response()->json([
            'data' => $page?->layout_json ?? [],
        ]);
    }

    /** GET /store/{vendorSlug}/orders/{reference} — guest order status */
    public function orderStatus(string $vendorSlug, string $reference): JsonResponse
    {
        $vendor = $this->resolveVendor($vendorSlug);

        $order = Order::with(['items'])
            ->where('vendor_id', $vendor->id)
            ->where('reference', $reference)
            ->where('channel', 'online')
            ->first();

        if (! $order) {
            return response()->json(['message' => 'Order not found.'], 404);
        }

        return response()->json([
            'data' => [
                'reference'       => $order->reference,
                'status'          => $order->status,
                'fulfillment'     => $order->fulfillment_status,
                'total'           => (float) $order->total,
                'customer_name'   => $order->customer_name,
                'shipping_address'=> $order->shipping_address,
                'items'           => $order->items->map(fn ($i) => [
                    'name'     => $i->product_name,
                    'qty'      => (float) $i->quantity,
                    'price'    => (float) $i->unit_price,
                    'total'    => (float) $i->total,
                ]),
                'created_at' => $order->created_at?->toDateTimeString(),
            ],
        ]);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function resolveVendor(string $slug): Vendor
    {
        $vendor = Vendor::where('slug', $slug)
            ->where('status', 'active')
            ->where(function ($q) {
                $q->whereNull('is_store_active')->orWhere('is_store_active', true);
            })
            ->first();

        if (! $vendor) {
            abort(404, 'Store not found.');
        }

        return $vendor;
    }

    private function vendorPayload(Vendor $vendor): array
    {
        $logoUrl = null;
        if (is_string($vendor->logo_url) && $vendor->logo_url !== '') {
            $logoUrl = Storage::disk('public')->url($vendor->logo_url);
        }

        $displayName = is_string($vendor->store_name) && trim($vendor->store_name) !== ''
            ? trim($vendor->store_name)
            : $vendor->name;

        return [
            'slug'            => $vendor->slug,
            'name'            => $vendor->name,
            'display_name'    => $displayName,
            'logo_url'        => $logoUrl,
            'about_title'     => $vendor->about_title,
            'about_content'   => $vendor->about_content,
            'contact_phone'   => $vendor->contact_phone,
            'contact_email'   => $vendor->contact_email,
            'contact_address' => $vendor->contact_address,
            'primary_color'   => $vendor->primary_color ?? '#0f172a',
            'secondary_color' => $vendor->secondary_color ?? '#64748b',
            'theme_mode'      => $vendor->theme_mode ?? 'light',
            'store_theme'     => StoreThemes::sanitize($vendor->store_theme),
            'currency'             => $vendor->currency ?? 'USD',
            'reservations_enabled' => (bool) $vendor->reservations_enabled,
        ];
    }

    private function productPayload(Product $product, bool $full = false): array
    {
        $primaryImage = $product->images?->first()?->url;
        if (! is_string($primaryImage) || $primaryImage === '') {
            $primaryImage = $this->resolveProductImageUrl($product->image);
        }
        $primaryImage = $this->appendCacheVersion($primaryImage, $product->updated_at?->timestamp);

        // Check if product has required options (used by card to decide button label)
        $hasRequiredOptions = $product->relationLoaded('options')
            ? $product->options->where('is_required', true)->isNotEmpty()
            : $product->options()->where('is_required', true)->exists();

        $payload = [
            'id'                   => $product->id,
            'name'                 => $product->name,
            'price'                => (float) $product->price,
            'unit'                 => $product->unit,
            'category'             => $product->category ? ['id' => $product->category->id, 'name' => $product->category->name] : null,
            'image'                => $primaryImage,
            'images'               => $product->images?->map(fn ($img) => [
                'id'  => $img->id,
                'url' => $this->appendCacheVersion($img->url, $img->updated_at?->timestamp ?? $product->updated_at?->timestamp),
                'alt' => $img->alt,
            ]) ?? [],
            'has_required_options' => $hasRequiredOptions,
        ];

        if ($full) {
            $payload['description'] = $product->description;
            $payload['sku']         = $product->sku;
            $payload['options']     = $product->relationLoaded('options')
                ? $product->options->map(fn ($opt) => [
                    'id'          => $opt->id,
                    'name'        => $opt->name,
                    'type'        => $opt->type,
                    'is_required' => $opt->is_required,
                    'values'      => $opt->values->map(fn ($v) => [
                        'id'          => $v->id,
                        'value'       => $v->value,
                        'price_delta' => (float) $v->price_delta,
                    ])->values()->all(),
                ])->values()->all()
                : [];
        }

        return $payload;
    }

    private function resolveProductImageUrl(?string $value): ?string
    {
        if (! is_string($value) || $value === '') {
            return null;
        }

        if (str_starts_with($value, 'http://') || str_starts_with($value, 'https://')) {
            return $value;
        }

        return Storage::disk('public')->url($value);
    }

    private function appendCacheVersion(?string $url, int|string|null $version): ?string
    {
        if (! is_string($url) || $url === '') {
            return null;
        }

        if ($version === null || $version === '') {
            return $url;
        }

        return $url.(str_contains($url, '?') ? '&' : '?').'v='.$version;
    }
}
