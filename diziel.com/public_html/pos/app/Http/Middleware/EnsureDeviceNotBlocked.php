<?php

namespace App\Http\Middleware;

use App\Models\UserDevice;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureDeviceNotBlocked
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user) {
            return $next($request);
        }

        $fingerprint = $this->buildFingerprint(
            $request->ip(),
            (string) $request->userAgent(),
            (string) $request->header('Accept-Language')
        );
        $deviceToken = $this->resolveDeviceToken($request);
        $ipAddress = trim((string) $request->ip());
        $userAgent = (string) $request->userAgent();
        $deviceFamily = $this->extractDeviceFamily($userAgent);
        $deviceKey = $this->buildDeviceKey($ipAddress, (string) $request->header('Accept-Language'), $deviceFamily);

        $query = UserDevice::query()
            ->where('user_id', $user->id)
            ->where('vendor_id', $user->vendor_id)
            ->where('is_blocked', true)
            ->where(function ($query) use ($deviceToken, $ipAddress, $userAgent, $fingerprint, $deviceKey) {
                $query->where('device_key', $deviceKey);

                if ($deviceToken !== null) {
                    $query->orWhere('device_token', $deviceToken);
                }

                if ($ipAddress !== '' || $userAgent !== '') {
                    $query->orWhere(function ($subQuery) use ($ipAddress, $userAgent) {
                        $subQuery->where('ip_address', $ipAddress !== '' ? $ipAddress : null)
                            ->where('user_agent', $userAgent !== '' ? $userAgent : null);
                    });
                }

                if ($deviceToken === null) {
                    // Legacy fallback for old clients that do not send X-Device-Token.
                    $query->orWhere('device_fingerprint', $fingerprint);
                }
            });

        $device = $query->first();

        if ($device && $device->is_blocked) {
            $user->tokens()->delete();

            return response()->json([
                'message' => 'Device blocked',
                'code' => 'device_blocked',
            ], 403);
        }

        return $next($request);
    }

    private function buildFingerprint(?string $ipAddress, ?string $userAgent, ?string $acceptLanguage): string
    {
        return hash('sha256', trim((string) $userAgent) . '|' . trim((string) $ipAddress) . '|' . trim((string) $acceptLanguage));
    }

    private function resolveDeviceToken(Request $request): ?string
    {
        $token = trim((string) $request->header('X-Device-Token'));
        if ($token === '') {
            return null;
        }

        return mb_substr($token, 0, 120);
    }

    private function extractDeviceFamily(string $userAgent): string
    {
        $ua = trim($userAgent);
        if (str_contains($ua, 'iPhone')) {
            return 'iPhone';
        }
        if (str_contains($ua, 'iPad')) {
            return 'iPad';
        }
        if (str_contains($ua, 'Android')) {
            return 'Android';
        }
        if (str_contains($ua, 'Windows NT')) {
            return 'Windows';
        }
        if (str_contains($ua, 'Mac OS X')) {
            return 'macOS';
        }
        if (str_contains($ua, 'Linux')) {
            return 'Linux';
        }

        return 'Unknown';
    }

    private function buildDeviceKey(string $ipAddress, string $acceptLanguage, string $deviceFamily): string
    {
        return hash('sha256', trim($ipAddress) . '|' . trim($acceptLanguage) . '|' . trim($deviceFamily));
    }
}
