<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Menu\SaveMenuProductsRequest;
use App\Http\Requests\Menu\UpdateMenuRequest;
use App\Http\Requests\Menu\UploadMenuLogoRequest;
use App\Http\Resources\MenuResource;
use App\Models\MenuProductConfig;
use App\Models\Product;
use App\Models\Vendor;
use App\Models\VendorMenu;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class MenuController extends Controller
{
    /** GET /menu — the vendor's menu settings (auto-created with defaults on first access). */
    public function show(Request $request): JsonResponse
    {
        // Force 200: a freshly auto-created model would otherwise yield 201 on a GET.
        return (new MenuResource($this->resolveMenu($request->user()->vendor_id)))
            ->response()
            ->setStatusCode(200);
    }

    /** PUT|POST /menu — update menu settings. */
    public function update(UpdateMenuRequest $request): MenuResource
    {
        $menu = $this->resolveMenu($request->user()->vendor_id);
        $menu->update($request->validated());

        return new MenuResource($menu->fresh());
    }

    /** POST /menu/logo — upload the menu logo to the public disk. */
    public function uploadLogo(UploadMenuLogoRequest $request): MenuResource
    {
        $menu = $this->resolveMenu($request->user()->vendor_id);

        $this->deleteStoredLogo($menu);

        $ext  = strtolower($request->file('logo')->getClientOriginalExtension() ?: 'png');
        $ext  = in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true) ? $ext : 'png';
        $path = $request->file('logo')->storeAs('menu-logos', $menu->id.'.'.$ext, 'public');

        $menu->update(['logo_path' => $path]);

        return new MenuResource($menu->fresh());
    }

    /**
     * GET /menu/products — every vendor product merged with its menu config overlay.
     * Mirrors the Flutter cubit merge: live product data wins for name/image/category/price,
     * the config supplies menu_price / visibility / order.
     */
    public function products(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;
        $menu     = $this->resolveMenu($vendorId);

        $products = Product::with('category:id,name')
            ->where('vendor_id', $vendorId)
            ->orderBy('name')
            ->get();

        $configs = MenuProductConfig::where('menu_id', $menu->id)
            ->get()
            ->keyBy('product_id');

        $data = $products->map(function (Product $product) use ($configs) {
            return $this->productPayload($product, $configs->get($product->id));
        })->values();

        return response()->json(['data' => $data, 'message' => 'Success.']);
    }

    /**
     * PUT /menu/products — bulk upsert the per-product config (visibility, menu_price, order).
     * The client sends the full list (as the Flutter app does), so we upsert each row.
     */
    public function saveProducts(SaveMenuProductsRequest $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;
        $menu     = $this->resolveMenu($vendorId);

        DB::transaction(function () use ($request, $vendorId, $menu) {
            foreach ($request->validated()['products'] as $row) {
                MenuProductConfig::updateOrCreate(
                    ['menu_id' => $menu->id, 'product_id' => $row['product_id']],
                    [
                        'vendor_id'     => $vendorId,
                        'menu_price'    => $row['menu_price'] ?? null,
                        'is_visible'    => $row['is_visible'] ?? true,
                        'display_order' => $row['display_order'] ?? 0,
                    ]
                );
            }
        });

        return response()->json(['data' => null, 'message' => 'Menu products saved.']);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function resolveMenu(string $vendorId): VendorMenu
    {
        $menu = VendorMenu::where('vendor_id', $vendorId)->first();
        if ($menu) {
            return $menu;
        }

        $vendor = Vendor::find($vendorId);

        // refresh() reloads DB-default columns (colors, flags) onto the new model.
        return VendorMenu::create([
            'vendor_id' => $vendorId,
            'slug'      => $this->uniqueSlug($vendor),
            'name'      => $vendor?->store_name ?: ($vendor?->name ?? ''),
            'currency'  => $vendor?->currency ?: 'EGP',
        ])->refresh();
    }

    private function uniqueSlug(?Vendor $vendor): string
    {
        $base = $vendor?->slug ?: ('menu-'.substr((string) ($vendor?->id ?? uniqid()), 0, 12));
        $base = strtolower($base);
        $slug = $base;
        $i    = 1;
        while (VendorMenu::where('slug', $slug)->exists()) {
            $slug = $base.'-'.$i++;
        }

        return $slug;
    }

    private function productPayload(Product $product, ?MenuProductConfig $config): array
    {
        $menuPrice     = $config?->menu_price !== null ? (float) $config->menu_price : null;
        $originalPrice = (float) $product->price;

        return [
            'product_id'      => $product->id,
            'product_name'    => $product->name,
            'product_image'   => $this->resolveImageUrl($product->image, $product->updated_at?->timestamp),
            'category_id'     => $product->category_id,
            'category_name'   => $product->category?->name,
            'original_price'  => $originalPrice,
            'menu_price'      => $menuPrice,
            'effective_price' => $menuPrice ?? $originalPrice,
            'is_visible'      => $config?->is_visible ?? true,
            'display_order'   => $config?->display_order ?? 0,
        ];
    }

    private function resolveImageUrl(?string $value, int|string|null $version = null): ?string
    {
        if (! is_string($value) || $value === '') {
            return null;
        }

        $url = (str_starts_with($value, 'http://') || str_starts_with($value, 'https://'))
            ? $value
            : Storage::disk('public')->url($value);

        return $version ? $url.(str_contains($url, '?') ? '&' : '?').'v='.$version : $url;
    }

    private function deleteStoredLogo(VendorMenu $menu): void
    {
        $path = $menu->logo_path;
        if (is_string($path) && str_starts_with($path, 'menu-logos/')) {
            Storage::disk('public')->delete($path);
        }
    }
}
