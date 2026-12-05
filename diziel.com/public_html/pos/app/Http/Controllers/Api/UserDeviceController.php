<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\UserDevice;
use App\Services\ActivityLogService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class UserDeviceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $this->markExpiredDevices($request->user()->id, $request->user()->vendor_id);

        $currentFingerprint = $this->buildFingerprint(
            $request->ip(),
            (string) $request->userAgent(),
            (string) $request->header('Accept-Language')
        );
        $currentDeviceToken = $this->resolveDeviceToken($request);

        $devices = UserDevice::query()
            ->with('user:id,name,email')
            ->where('vendor_id', $request->user()->vendor_id)
            ->where('user_id', $request->user()->id)
            ->orderByDesc('last_login_at')
            ->orderByDesc('created_at')
            ->get();

        return response()->json([
            'data' => $devices->map(fn (UserDevice $device) => $this->payload($device, $currentFingerprint, $currentDeviceToken)),
            'message' => 'Success.',
        ]);
    }

    public function block(Request $request, UserDevice $device): JsonResponse
    {
        $this->authorizeDevice($request, $device);
        $token = $device->device_token;
        $ipAddress = $device->ip_address;
        $userAgent = $device->user_agent;
        $deviceKey = $device->device_key;

        UserDevice::query()
            ->where('user_id', $request->user()->id)
            ->where('vendor_id', $request->user()->vendor_id)
            ->where(function ($query) use ($token, $ipAddress, $userAgent, $device, $deviceKey) {
                $hasDeviceKey = $deviceKey !== null && $deviceKey !== '';
                $hasToken = $token !== null && $token !== '';
                $hasIpUa = ($ipAddress !== null && $ipAddress !== '') || ($userAgent !== null && $userAgent !== '');

                if ($hasDeviceKey) {
                    $query->where('device_key', $deviceKey);
                }

                if ($hasToken) {
                    $query->orWhere('device_token', $token);
                }

                if ($hasIpUa) {
                    $query->orWhere(function ($subQuery) use ($ipAddress, $userAgent) {
                        $subQuery->where('ip_address', $ipAddress)
                            ->where('user_agent', $userAgent);
                    });
                }

                if (! $hasDeviceKey && ! $hasToken && ! $hasIpUa) {
                    $query->whereKey($device->id);
                }
            })
            ->update(['is_blocked' => true]);

        app(ActivityLogService::class)->logAction($request->user(), 'user_device.blocked', UserDevice::class, $device->id);

        return response()->json([
            'data' => $this->payload($device->fresh()),
            'message' => 'Device blocked.',
        ]);
    }

    public function unblock(Request $request, UserDevice $device): JsonResponse
    {
        $this->authorizeDevice($request, $device);
        $device->update(['is_blocked' => false]);

        app(ActivityLogService::class)->logAction($request->user(), 'user_device.unblocked', UserDevice::class, $device->id);

        return response()->json([
            'data' => $this->payload($device->fresh()),
            'message' => 'Device unblocked.',
        ]);
    }

    public function logoutAll(Request $request): JsonResponse
    {
        $user = $request->user();
        $count = $user->tokens()->count();
        $user->tokens()->delete();
        $newDeviceToken = (string) str()->uuid();
        $currentDevice = $this->resolveCurrentDevice($request, $user->id, $user->vendor_id);
        if ($currentDevice) {
            $currentDevice->forceFill(['device_token' => $newDeviceToken])->save();
        }

        app(ActivityLogService::class)->logAction($user, 'auth.logout_all_devices');

        return response()->json([
            'data' => [
                'revoked_tokens' => $count,
                'device_token' => $newDeviceToken,
            ],
            'message' => 'Logged out from all devices.',
        ]);
    }

    public function logout(Request $request, UserDevice $device): JsonResponse
    {
        $this->authorizeDevice($request, $device);

        $revoked = 0;
        if ($device->device_token) {
            $revoked = $request->user()->tokens()
                ->where('name', 'pos-token:' . $device->device_token)
                ->delete();
        }

        $device->forceFill(['last_login_at' => null])->save();
        app(ActivityLogService::class)->logAction($request->user(), 'auth.logout_device', UserDevice::class, $device->id);

        return response()->json([
            'data' => $this->payload($device->fresh()),
            'meta' => ['revoked_tokens' => $revoked],
            'message' => 'Device logged out.',
        ]);
    }

    private function authorizeDevice(Request $request, UserDevice $device): void
    {
        abort_if($device->vendor_id !== $request->user()->vendor_id, 404);
        abort_if($device->user_id !== $request->user()->id, 404);
    }

    private function payload(UserDevice $device, ?string $currentFingerprint = null, ?string $currentDeviceToken = null): array
    {
        $isCurrentByToken = (string) $device->device_token !== '' && $currentDeviceToken !== null
            ? hash_equals((string) $device->device_token, $currentDeviceToken)
            : false;
        $isCurrentByFingerprint = (string) $device->device_fingerprint !== '' && $currentFingerprint !== null
            ? hash_equals((string) $device->device_fingerprint, $currentFingerprint)
            : false;

        return [
            'id' => $device->id,
            'device_name' => $device->device_name,
            'ip_address' => $device->ip_address,
            'city' => $device->city,
            'country' => $device->country,
            'user_agent' => $device->user_agent,
            'device_fingerprint' => $device->device_fingerprint,
            'device_token' => $device->device_token,
            'device_key' => $device->device_key,
            'last_login_at' => $device->last_login_at?->toDateTimeString(),
            'is_blocked' => $device->is_blocked,
            'is_expired' => $device->is_expired,
            'is_current_device' => $isCurrentByToken || $isCurrentByFingerprint,
            'user' => [
                'name' => $device->user?->name,
                'email' => $device->user?->email,
            ],
            'created_at' => $device->created_at?->toDateTimeString(),
        ];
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

    private function markExpiredDevices(string $userId, string $vendorId): void
    {
        $expiryDays = max(1, (int) config('pos.device_expiry_days', 60));
        UserDevice::query()
            ->where('user_id', $userId)
            ->where('vendor_id', $vendorId)
            ->whereNotNull('last_login_at')
            ->where('last_login_at', '<', now()->subDays($expiryDays))
            ->update(['is_expired' => true]);
    }

    private function resolveCurrentDevice(Request $request, string $userId, string $vendorId): ?UserDevice
    {
        $token = $this->resolveDeviceToken($request);
        if ($token !== null) {
            return UserDevice::query()
                ->where('user_id', $userId)
                ->where('vendor_id', $vendorId)
                ->where('device_token', $token)
                ->first();
        }

        $fingerprint = $this->buildFingerprint(
            $request->ip(),
            (string) $request->userAgent(),
            (string) $request->header('Accept-Language')
        );

        return UserDevice::query()
            ->where('user_id', $userId)
            ->where('vendor_id', $vendorId)
            ->where('device_fingerprint', $fingerprint)
            ->first();
    }
}
