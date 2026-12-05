<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\UpdateVendorStoreSettingsRequest;
use App\Models\Vendor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class VendorStoreSettingsController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        return response()->json([
            'data' => $this->toResource($vendor),
        ]);
    }

    public function update(UpdateVendorStoreSettingsRequest $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $data = $request->validated();

        if (array_key_exists('store_name', $data)) {
            $vendor->store_name = $data['store_name'];
            if (empty($data['slug']) && is_string($data['store_name']) && $data['store_name'] !== '') {
                $vendor->slug = Str::slug($data['store_name']);
            }
        }

        if (array_key_exists('slug', $data) && is_string($data['slug']) && $data['slug'] !== '') {
            $vendor->slug = $data['slug'];
        }

        foreach ([
            'store_description',
            'meta_title',
            'meta_description',
            'about_title',
            'about_content',
            'contact_phone',
            'contact_email',
            'contact_address',
        ] as $key) {
            if (array_key_exists($key, $data)) {
                $vendor->{$key} = $data[$key];
            }
        }

        if (array_key_exists('is_store_active', $data)) {
            $vendor->is_store_active = (bool) $data['is_store_active'];
        }

        $vendor->save();

        return response()->json([
            'data' => $this->toResource($vendor->fresh()),
            'message' => 'Store settings updated successfully.',
        ]);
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
            'store_name' => $vendor->store_name ?: $vendor->name,
            'slug' => $vendor->slug,
            'store_description' => $vendor->store_description,
            'is_store_active' => (bool) ($vendor->is_store_active ?? true),
            'meta_title' => $vendor->meta_title,
            'meta_description' => $vendor->meta_description,
            'about_title' => $vendor->about_title,
            'about_content' => $vendor->about_content,
            'contact_phone' => $vendor->contact_phone,
            'contact_email' => $vendor->contact_email,
            'contact_address' => $vendor->contact_address,
            'primary_color' => $vendor->primary_color ?? '#0f172a',
            'secondary_color' => $vendor->secondary_color ?? '#64748b',
            'logo_url' => $logoUrl,
        ];
    }
}
