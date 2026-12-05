<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\UpdateVendorSettingsRequest;
use App\Models\Vendor;
use App\Support\OrderFulfillmentStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class VendorSettingsController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        return response()->json([
            'data' => [
                'default_order_status' => $vendor->default_order_status ?? OrderFulfillmentStatus::PREPARING,
                'reservations_enabled' => (bool) $vendor->reservations_enabled,
            ],
        ]);
    }

    public function update(UpdateVendorSettingsRequest $request): JsonResponse
    {
        /** @var Vendor $vendor */
        $vendor = $request->attributes->get('vendor');
        abort_unless($vendor instanceof Vendor, 403);

        $validated = $request->validated();

        if (isset($validated['default_order_status'])) {
            $vendor->default_order_status = $validated['default_order_status'];
        }

        if (array_key_exists('reservations_enabled', $validated)) {
            $vendor->reservations_enabled = (bool) $validated['reservations_enabled'];
        }

        $vendor->save();

        return response()->json([
            'data' => [
                'default_order_status' => $vendor->default_order_status,
                'reservations_enabled' => (bool) $vendor->reservations_enabled,
            ],
        ]);
    }
}
