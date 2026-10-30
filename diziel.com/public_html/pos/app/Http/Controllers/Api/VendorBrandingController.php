<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\UpdateVendorBrandingRequest;
use App\Models\Vendor;
use App\Support\StoreThemes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class VendorBrandingController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        return response()->json(['data' => $this->toResource($vendor)]);
    }

    public function update(UpdateVendorBrandingRequest $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $data = $request->validated();

        if ($request->boolean('remove_logo')) {
            $this->deleteStoredLogo($vendor);
            $vendor->logo_url = null;
        }

        if ($request->hasFile('logo')) {
            $this->deleteStoredLogo($vendor);
            $ext = strtolower($request->file('logo')->getClientOriginalExtension() ?: 'png');
            $ext = in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true) ? $ext : 'png';
            $path = $request->file('logo')->storeAs('vendor-logos', $vendor->id.'.'.$ext, 'public');
            $vendor->logo_url = $path;
        }

        unset($data['logo'], $data['remove_logo']);

        foreach (['primary_color', 'secondary_color', 'theme_mode', 'store_theme'] as $key) {
            if (array_key_exists($key, $data) && $data[$key] !== null && $data[$key] !== '') {
                $vendor->{$key} = $key === 'store_theme'
                    ? StoreThemes::normalize((string) $data[$key])
                    : $data[$key];
            }
        }

        if (config('branding.custom_domain_enabled') && array_key_exists('branding_domain', $data)) {
            $raw = $data['branding_domain'];
            $vendor->branding_domain = is_string($raw) && $raw !== ''
                ? strtolower(trim(preg_replace('#^https?://#i', '', rtrim($raw, '/'))))
                : null;
        }

        if (array_key_exists('default_order_status', $data) && $data['default_order_status'] !== null && $data['default_order_status'] !== '') {
            $vendor->default_order_status = $data['default_order_status'];
        }

        $vendor->save();

        return response()->json(['data' => $this->toResource($vendor->fresh())]);
    }

    private function deleteStoredLogo(Vendor $vendor): void
    {
        $path = $vendor->logo_url;
        if (! is_string($path) || $path === '') {
            return;
        }
        if (! str_starts_with($path, 'vendor-logos/')) {
            return;
        }
        Storage::disk('public')->delete($path);
    }

    /**
     * @return array<string, mixed>
     */
    private function toResource(Vendor $vendor): array
    {
        $logoUrl = null;
        if (is_string($vendor->logo_url) && $vendor->logo_url !== '') {
            $logoUrl = Storage::disk('public')->url($vendor->logo_url);
        }

        return [
            'vendor_name' => $vendor->name,
            'vendor_slug' => $vendor->slug,
            'logo_url' => $logoUrl,
            'primary_color' => $vendor->primary_color ?? '#0f172a',
            'secondary_color' => $vendor->secondary_color ?? '#64748b',
            'theme_mode' => in_array($vendor->theme_mode, ['light', 'dark'], true) ? $vendor->theme_mode : 'light',
            'store_theme' => StoreThemes::sanitize($vendor->store_theme),
            'available_themes' => StoreThemes::all(),
            'domain' => config('branding.custom_domain_enabled') ? $vendor->branding_domain : null,
            'default_order_status' => $vendor->default_order_status ?? 'preparing',
        ];
    }
}
