<?php

namespace App\Http\Middleware;

use App\Models\Vendor;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ResolveVendor
{
    /**
     * Resolves the tenant from the authenticated user's vendor_id.
     *
     * Optional white-label routing: {@see \App\Http\Controllers\Api\PublicVendorBrandingController}
     * can resolve {@link \App\Models\Vendor::$branding_domain} by hostname when
     * {@see config('branding.custom_domain_enabled')} is true (otherwise host lookup is disabled).
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        $vendor = Vendor::query()
            ->where('id', $user->vendor_id)
            ->first();

        if (! $vendor) {
            return response()->json(['message' => 'Vendor not found.', 'code' => 'vendor_not_found'], 403);
        }

        app()->instance(Vendor::class, $vendor);
        $request->attributes->set('vendor', $vendor);

        return $next($request);
    }
}
