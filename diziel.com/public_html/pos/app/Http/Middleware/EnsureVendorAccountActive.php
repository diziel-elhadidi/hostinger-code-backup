<?php

namespace App\Http\Middleware;

use App\Models\Vendor;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Blocks tenant API access when the vendor account is not active
 * (suspended / inactive). Runs after {@see ResolveVendor}.
 */
class EnsureVendorAccountActive
{
    public function handle(Request $request, Closure $next): Response
    {
        /** @var Vendor|null $vendor */
        $vendor = $request->attributes->get('vendor');

        if (! $vendor instanceof Vendor) {
            return response()->json([
                'message' => 'Vendor context missing.',
                'code' => 'vendor_context_missing',
            ], 403);
        }

        $effective = $vendor->effectiveAccountStatus();

        if ($effective !== 'active') {
            return response()->json([
                'message' => match ($effective) {
                    'suspended' => 'This vendor account has been suspended.',
                    default => 'This vendor account is not active.',
                },
                'code' => 'vendor_account_inactive',
                'status' => $effective,
            ], 403);
        }

        return $next($request);
    }
}
