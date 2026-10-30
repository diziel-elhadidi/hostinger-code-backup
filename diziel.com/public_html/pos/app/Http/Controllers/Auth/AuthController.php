<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Models\Subscription;
use App\Models\User;
use App\Models\UserDevice;
use App\Services\ActivityLogService;
use App\Services\AnalyticsRollupService;
use App\Services\FirebaseService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\DB;
use Throwable;

class AuthController extends Controller
{
    public function login(LoginRequest $request): JsonResponse
    {
        $user = User::with(['roles.permissions', 'vendor'])
            ->where('email', $request->email)
            ->where('is_active', true)
            ->first();

        if (! $user || ! Hash::check($request->password, $user->password)) {
            return response()->json(['message' => 'Invalid credentials.', 'code' => 'invalid_credentials'], 401);
        }

        $vendor = $user->vendor;

        // Super-admin accounts have no vendor — skip subscription check.
        if ($user->is_super_admin || ! $vendor) {
            return response()->json(['message' => 'Use the admin panel to log in.', 'code' => 'use_admin_login'], 403);
        }

        if (! $vendor->isAccountActive()) {
            return response()->json([
                'message' => match ($vendor->effectiveAccountStatus()) {
                    'suspended' => 'This vendor account has been suspended. Please contact support.',
                    default => 'This vendor account is not active.',
                },
                'code' => 'vendor_account_inactive',
                'status' => $vendor->effectiveAccountStatus(),
            ], 403);
        }

        // Block login if the vendor's subscription is expired/suspended/cancelled.
        $latestSub = Subscription::where('vendor_id', $vendor->id)->latest()->first();
        if ($latestSub) {
            if ($latestSub->expires_at && $latestSub->expires_at->isPast()) {
                $latestSub->update(['status' => 'expired']);
                $latestSub->status = 'expired';
            }

            if (in_array($latestSub->status, ['expired', 'suspended', 'cancelled'])) {
                return response()->json([
                    'message' => match ($latestSub->status) {
                        'expired'   => 'Your subscription has expired. Please renew to continue.',
                        'suspended' => 'Your account has been suspended. Please contact support.',
                        default     => 'Your subscription is inactive.',
                    },
                    'code' => 'subscription_' . $latestSub->status,
                ], 402);
            }
        }

        $fingerprint = $this->buildDeviceFingerprint(
            $request->ip(),
            (string) $request->userAgent(),
            (string) $request->header('Accept-Language')
        );
        $incomingDeviceToken = $this->resolveDeviceToken($request);
        $this->invalidateDuplicateDeviceTokens($incomingDeviceToken, $user->id, $user->vendor_id);
        $deviceToken = $this->generateDeviceToken();
        $ipAddress = trim((string) $request->ip());
        $userAgent = (string) $request->userAgent();
        $acceptLanguage = (string) $request->header('Accept-Language');
        $deviceFamily = $this->extractDeviceFamily($userAgent);
        $deviceKey = $this->buildDeviceKey($ipAddress, $acceptLanguage, $deviceFamily);

        $device = $this->resolveTrackedDevice(
            userId: $user->id,
            vendorId: $user->vendor_id,
            deviceKey: $deviceKey,
            fingerprint: $fingerprint
        );
        $isNewDevice = ! $device->exists;
        $hadPriorLogins = UserDevice::query()
            ->where('user_id', $user->id)
            ->where('vendor_id', $user->vendor_id)
            ->exists();
        $previousIp = $device->ip_address;
        $previousCountry = $device->country;

        if ($device->exists && $device->is_blocked) {
            return response()->json(['message' => 'Device blocked', 'code' => 'device_blocked'], 403);
        }

        $location = $this->resolveLocation($request->ip());

        $device->fill([
            'device_name' => $this->resolveDeviceName((string) $request->userAgent()),
            'ip_address' => $ipAddress !== '' ? $ipAddress : null,
            'city' => $location['city'],
            'country' => $location['country'],
            'user_agent' => $userAgent !== '' ? $userAgent : null,
            'device_fingerprint' => $fingerprint,
            'device_token' => $deviceToken,
            'device_key' => $deviceKey,
            'last_login_at' => now(),
            'is_expired' => false,
        ]);
        $device->save();

        $this->enforceDeviceLimit($user->id, $user->vendor_id, $device->id);

        if ($this->isSuspiciousLogin(
            isNewDevice: $isNewDevice,
            hadPriorLogins: $hadPriorLogins,
            previousIp: $previousIp,
            previousCountry: $previousCountry,
            currentIp: (string) $request->ip(),
            currentCountry: $location['country'],
        )) {
            app(ActivityLogService::class)->logAction($user, 'security.suspicious_login', UserDevice::class, $device->id);
        }

        $user->update(['last_login_at' => now()]);

        $tokenName = $this->tokenNameForDevice($deviceToken);
        $user->tokens()->where('name', $tokenName)->delete();
        $token = $user->createToken($tokenName)->plainTextToken;
        app(ActivityLogService::class)->logAction($user, 'auth.login');

        if ($user->vendor_id) {
            app(AnalyticsRollupService::class)->touchStoreOpened($user->vendor_id);
            app(FirebaseService::class)->logEvent('store_opened', [
                'vendor_id' => $user->vendor_id,
            ]);
        }

        return response()->json([
            'token' => $token,
            'device_token' => $deviceToken,
            'user'  => $this->formatUser($user),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        app(ActivityLogService::class)->logAction($request->user(), 'auth.logout');
        $request->user()->currentAccessToken()->delete();

        return response()->json(['data' => null, 'message' => 'Logged out.']);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user()->load([
            'roles.permissions',
            'directPermissions',
            'vendor:id,subscription_status,currency,reservations_enabled',
        ]);

        return response()->json([
            'user' => $this->formatUser($user),
        ]);
    }

    private function formatUser(User $user): array
    {
        $user->loadMissing(['roles.permissions', 'directPermissions']);

        // Effective permissions = roles + direct + Owner expansion + alias expansion.
        $permissions = $user->forgetPermissionCache()->allPermissions()->values();

        $directPermissions = $user->directPermissions
            ->filter(fn ($p) => (bool) ($p->pivot->granted ?? true))
            ->pluck('name')
            ->values();

        return [
            'id'                  => $user->id,
            'vendor_id'           => $user->vendor_id,
            'is_super_admin'      => (bool) $user->is_super_admin,
            'name'                => $user->name,
            'email'               => $user->email,
            'roles'               => $user->roles->pluck('name'),
            'role_objects'        => $user->roles->map(fn ($r) => [
                'id'           => $r->id,
                'name'         => $r->name,
                'is_protected' => (bool) ($r->is_protected ?? false),
                'is_owner'     => $r->name === 'Owner',
            ])->values(),
            'permissions'         => $permissions,
            'direct_permissions'  => $directPermissions,
            'features'             => $user->vendor?->features()->pluck('features.key')->values()->all() ?? [],
            'subscription_status'  => $user->vendor?->subscription_status,
            'currency'             => strtoupper((string) ($user->vendor?->currency ?? 'USD')),
            'reservations_enabled' => (bool) ($user->vendor?->reservations_enabled ?? false),
        ];
    }

    private function buildDeviceFingerprint(?string $ipAddress, ?string $userAgent, ?string $acceptLanguage): string
    {
        return hash('sha256', trim((string) $userAgent) . '|' . trim((string) $ipAddress) . '|' . trim((string) $acceptLanguage));
    }

    private function resolveDeviceName(string $userAgent): ?string
    {
        $ua = trim($userAgent);
        if ($ua === '') {
            return null;
        }

        $browser = 'Browser';
        $os = 'Device';

        if (str_contains($ua, 'Edg/')) {
            $browser = 'Edge';
        } elseif (str_contains($ua, 'Chrome/') && ! str_contains($ua, 'Edg/')) {
            $browser = 'Chrome';
        } elseif (str_contains($ua, 'Safari/') && str_contains($ua, 'Version/') && ! str_contains($ua, 'Chrome/')) {
            $browser = 'Safari';
        } elseif (str_contains($ua, 'Firefox/')) {
            $browser = 'Firefox';
        }

        if (str_contains($ua, 'Windows NT')) {
            $os = 'Windows';
        } elseif (str_contains($ua, 'Android')) {
            $os = 'Android';
        } elseif (str_contains($ua, 'iPhone')) {
            $os = 'iPhone';
        } elseif (str_contains($ua, 'iPad')) {
            $os = 'iPad';
        } elseif (str_contains($ua, 'Mac OS X')) {
            $os = 'macOS';
        } elseif (str_contains($ua, 'Linux')) {
            $os = 'Linux';
        }

        return mb_substr("{$browser} on {$os}", 0, 120);
    }

    /**
     * @return array{city: ?string, country: ?string}
     */
    private function resolveLocation(?string $ipAddress): array
    {
        $ip = trim((string) $ipAddress);
        if ($ip === '' || ! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return ['city' => null, 'country' => null];
        }

        $cacheKey = 'geo:ip:' . $ip;

        try {
            /** @var array{city: ?string, country: ?string}|null $cached */
            $cached = Cache::get($cacheKey);
            if (is_array($cached) && array_key_exists('city', $cached) && array_key_exists('country', $cached)) {
                return [
                    'city' => $this->normalizeLocationValue($cached['city'] ?? null),
                    'country' => $this->normalizeLocationValue($cached['country'] ?? null),
                ];
            }

            $response = Http::timeout(2)
                ->acceptJson()
                ->get("http://ip-api.com/json/{$ip}", [
                    'fields' => 'status,country,city',
                ]);

            if (! $response->ok()) {
                return ['city' => null, 'country' => null];
            }

            $payload = $response->json();
            if (($payload['status'] ?? null) !== 'success') {
                return ['city' => null, 'country' => null];
            }

            $location = [
                'city' => $this->normalizeLocationValue($payload['city'] ?? null),
                'country' => $this->normalizeLocationValue($payload['country'] ?? null),
            ];

            Cache::put($cacheKey, $location, now()->addHours(24));

            return $location;
        } catch (Throwable) {
            return ['city' => null, 'country' => null];
        }
    }

    private function normalizeLocationValue(mixed $value): ?string
    {
        $normalized = trim((string) ($value ?? ''));

        return $normalized === '' ? null : mb_substr($normalized, 0, 120);
    }

    private function resolveDeviceToken(Request $request): ?string
    {
        $token = trim((string) $request->header('X-Device-Token'));
        if ($token === '') {
            return null;
        }

        return mb_substr($token, 0, 120);
    }

    private function resolveTrackedDevice(string $userId, string $vendorId, string $deviceKey, string $fingerprint): UserDevice
    {
        $device = UserDevice::query()->firstOrNew([
            'user_id' => $userId,
            'vendor_id' => $vendorId,
            'device_key' => $deviceKey,
        ]);

        if ($device->exists) {
            return $device;
        }

        // Backward-compatible fallback for old rows that predate device_key.
        $legacy = UserDevice::query()
            ->where('user_id', $userId)
            ->where('vendor_id', $vendorId)
            ->where('device_fingerprint', $fingerprint)
            ->first();

        return $legacy ?? $device;
    }

    private function generateDeviceToken(): string
    {
        return (string) str()->uuid();
    }

    private function tokenNameForDevice(string $deviceToken): string
    {
        return 'pos-token:' . $deviceToken;
    }

    private function invalidateDuplicateDeviceTokens(?string $incomingToken, string $userId, string $vendorId): void
    {
        if ($incomingToken === null) {
            return;
        }

        DB::table('personal_access_tokens')
            ->where('name', $this->tokenNameForDevice($incomingToken))
            ->delete();

        UserDevice::query()
            ->where('device_token', $incomingToken)
            ->where(function ($query) use ($userId, $vendorId) {
                $query->where('user_id', '!=', $userId)
                    ->orWhere('vendor_id', '!=', $vendorId);
            })
            ->delete();
    }

    private function enforceDeviceLimit(string $userId, string $vendorId, string $currentDeviceId): void
    {
        $maxDevices = (int) config('pos.max_devices_per_user', 0);
        if ($maxDevices <= 0) {
            return;
        }

        $query = UserDevice::query()
            ->where('user_id', $userId)
            ->where('vendor_id', $vendorId)
            ->orderByDesc('last_login_at')
            ->orderByDesc('created_at');

        $count = (clone $query)->count();
        if ($count <= $maxDevices) {
            return;
        }

        $strategy = (string) config('pos.max_devices_strategy', 'prune_oldest');
        if ($strategy === 'block_new_login') {
            UserDevice::query()->whereKey($currentDeviceId)->delete();
            throw ValidationException::withMessages([
                'email' => ['Maximum allowed devices reached. Please logout from another device first.'],
            ]);
        }

        $idsToPrune = $query
            ->skip($maxDevices)
            ->take(max(0, $count - $maxDevices))
            ->pluck('id');

        if ($idsToPrune->isNotEmpty()) {
            UserDevice::query()->whereIn('id', $idsToPrune)->delete();
        }
    }

    private function isSuspiciousLogin(
        bool $isNewDevice,
        bool $hadPriorLogins,
        ?string $previousIp,
        ?string $previousCountry,
        string $currentIp,
        ?string $currentCountry
    ): bool {
        if (! $hadPriorLogins) {
            return false;
        }

        $ipChanged = $previousIp !== null && $previousIp !== '' && $previousIp !== $currentIp;
        $countryChanged = $previousCountry !== null
            && $previousCountry !== ''
            && $currentCountry !== null
            && $currentCountry !== ''
            && $previousCountry !== $currentCountry;

        return $isNewDevice || $ipChanged || $countryChanged;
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

    private function detectDeviceType(string $userAgent): string
    {
        $ua = strtolower(trim($userAgent));
        if (str_contains($ua, 'iphone') || str_contains($ua, 'android') || str_contains($ua, 'mobile')) {
            return 'mobile';
        }

        return 'desktop';
    }

    private function buildDeviceKey(string $ipAddress, string $acceptLanguage, string $deviceFamily): string
    {
        return hash('sha256', trim($ipAddress) . '|' . trim($acceptLanguage) . '|' . trim($deviceFamily));
    }
}
