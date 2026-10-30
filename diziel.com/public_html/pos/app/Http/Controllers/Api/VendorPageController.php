<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\VendorPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class VendorPageController extends Controller
{
    private const ALLOWED_TYPES = ['hero', 'featured_products', 'categories', 'cta'];

    public function show(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $page = VendorPage::where('vendor_id', $vendorId)
            ->where('page_key', 'home')
            ->first();

        return response()->json([
            'data' => ['layout_json' => $page?->layout_json ?? []],
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $data = $request->validate([
            'sections'            => ['required', 'array'],
            'sections.*.id'       => ['required', 'string', 'max:50'],
            'sections.*.type'     => ['required', 'string', 'in:' . implode(',', self::ALLOWED_TYPES)],
            'sections.*.settings' => ['required', 'array'],
        ]);

        $page = VendorPage::updateOrCreate(
            ['vendor_id' => $vendorId, 'page_key' => 'home'],
            ['layout_json' => $data['sections']]
        );

        return response()->json([
            'data'    => ['layout_json' => $page->layout_json],
            'message' => 'Layout saved.',
        ]);
    }
}
