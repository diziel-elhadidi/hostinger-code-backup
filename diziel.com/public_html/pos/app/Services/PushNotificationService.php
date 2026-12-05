<?php

namespace App\Services;

use App\Models\DeviceToken;
use App\Models\User;
use Illuminate\Support\Collection;

class PushNotificationService
{
    public function __construct(private readonly FirebaseService $firebase) {}

    /**
     * Active user IDs for vendor alerts (same rule as in-app: exclude actor unless solo).
     *
     * @return list<string>
     */
    public function recipientUserIds(string $vendorId, ?string $excludeUserId): array
    {
        $allActive = User::query()
            ->where('vendor_id', $vendorId)
            ->where('is_active', true)
            ->pluck('id');

        if ($excludeUserId) {
            $filtered = $allActive->reject(fn (string $id) => $id === $excludeUserId)->values();
            if ($filtered->isNotEmpty()) {
                return $filtered->all();
            }
        }

        return $allActive->all();
    }

    /**
     * @param  array<string, mixed>  $data  FCM data payload (stringified by FirebaseService)
     */
    public function sendToVendorUserIds(string $vendorId, array $userIds, string $title, string $body, array $data = []): void
    {
        if ($userIds === []) {
            return;
        }

        $tokens = DeviceToken::query()
            ->where('vendor_id', $vendorId)
            ->whereIn('user_id', $userIds)
            ->pluck('token')
            ->unique()
            ->values();

        foreach ($tokens as $token) {
            $result = $this->firebase->sendPush((string) $token, $title, $body, $data);
            if ($result === 'invalid_token') {
                DeviceToken::query()->where('token', (string) $token)->delete();
            }
        }
    }
}
