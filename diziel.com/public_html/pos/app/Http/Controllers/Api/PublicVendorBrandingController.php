<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Vendor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Optional white-label: resolve tenant branding by custom hostname (no auth).
 * When {@see config('branding.custom_domain_enabled')} is false, host lookup is bypassed
 * and a neutral default payload is returned (no 404 by host).
 */
class PublicVendorBrandingController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        if (! config('branding.custom_domain_enabled')) {
            return response()->json([
                'data' => self::fallbackBrandingPayload(),
            ]);
        }

        $host = $this->normalizeHost((string) $request->query('host', $request->getHost()));

        if ($host === '') {
            return response()->json(['message' => 'Missing host.', 'code' => 'host_required'], 422);
        }

        $vendor = Vendor::query()
            ->where('branding_domain', $host)
            ->first();

        if (! $vendor) {
            return response()->json(['message' => 'Vendor not found for this host.', 'code' => 'not_found'], 404);
        }

        $logoUrl = null;
        if (is_string($vendor->logo_url) && $vendor->logo_url !== '') {
            $logoUrl = Storage::disk('public')->url($vendor->logo_url);
        }

        return response()->json([
            'data' => [
                'vendor_name' => $vendor->name,
                'logo_url' => $logoUrl,
                'primary_color' => $vendor->primary_color ?? '#0f172a',
                'secondary_color' => $vendor->secondary_color ?? '#64748b',
                'theme_mode' => in_array($vendor->theme_mode, ['light', 'dark'], true) ? $vendor->theme_mode : 'light',
                'domain' => $vendor->branding_domain,
            ],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public static function fallbackBrandingPayload(): array
    {
        return [
            'vendor_name' => '',
            'logo_url' => null,
            'primary_color' => '#0f172a',
            'secondary_color' => '#64748b',
            'theme_mode' => 'light',
            'domain' => null,
        ];
    }

    private function normalizeHost(string $host): string
    {
        $host = strtolower(trim($host));
        $host = str_replace(['http://', 'https://'], '', $host);
        $host = explode('/', $host, 2)[0];
        $host = explode(':', $host, 2)[0];
        if (Str::startsWith($host, 'www.')) {
            $host = substr($host, 4);
        }

        return $host;
    }
}
