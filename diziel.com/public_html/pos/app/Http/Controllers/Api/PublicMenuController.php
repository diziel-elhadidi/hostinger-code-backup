<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\MenuResource;
use App\Models\MenuProductConfig;
use App\Models\VendorMenu;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Storage;

class PublicMenuController extends Controller
{
    /** GET /public/menu/{slug} — public menu settings (replaces Firestore slugIndex + menus doc). */
    public function show(string $slug): JsonResponse|MenuResource
    {
        $menu = $this->resolveMenu($slug);
        if (! $menu) {
            return response()->json(['message' => 'Menu not found.'], 404);
        }

        return new MenuResource($menu);
    }

    /** GET /public/menu/{slug}/products — visible products ordered for display. */
    public function products(string $slug): JsonResponse
    {
        $menu = $this->resolveMenu($slug);
        if (! $menu) {
            return response()->json(['message' => 'Menu not found.'], 404);
        }

        $configs = MenuProductConfig::with(['product' => fn ($q) => $q->with('category:id,name')])
            ->where('menu_id', $menu->id)
            ->where('is_visible', true)
            ->orderBy('display_order')
            ->get()
            ->filter(fn ($c) => $c->product && $c->product->is_active)
            ->values();

        $data = $configs->map(function (MenuProductConfig $config) {
            $product       = $config->product;
            $menuPrice     = $config->menu_price !== null ? (float) $config->menu_price : null;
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
                'display_order'   => $config->display_order,
            ];
        });

        return response()->json(['data' => $data, 'message' => 'Success.']);
    }

    private function resolveMenu(string $slug): ?VendorMenu
    {
        return VendorMenu::where('slug', $slug)
            ->where('is_active', true)
            ->first();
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
}
