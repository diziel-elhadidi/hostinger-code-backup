<?php

namespace App\Http\Middleware;

use App\Models\Vendor;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class CheckVendorFeature
{
    public function handle(Request $request, Closure $next, string ...$features): Response
    {
        /** @var Vendor|null $vendor */
        $vendor = $request->attributes->get('vendor');
        if (! $vendor) {
            return response()->json(['message' => 'Vendor context missing.', 'code' => 'vendor_missing'], 403);
        }

        if ($features === []) {
            return $next($request);
        }

        $assigned = $vendor->features()->pluck('features.key');
        if ($assigned->isEmpty()) {
            // Keep old tenants fully operational until features are explicitly assigned.
            return $next($request);
        }

        foreach ($features as $feature) {
            if ($assigned->contains($feature)) {
                return $next($request);
            }
        }

        return response()->json(['message' => 'Feature not enabled.', 'code' => 'feature_not_enabled'], 403);
    }
}
