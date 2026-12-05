<?php

namespace App\Services;

use App\Models\User;
use App\Models\VendorNotification;

class NotificationService
{
    /**
     * @param  array<string, mixed>|null  $data
     */
    public function createNotification(
        ?string $vendorId,
        ?string $userId,
        string $type,
        string $title,
        ?string $message = null,
        ?array $data = null,
    ): VendorNotification {
        if ($vendorId === null) {
            throw new \InvalidArgumentException('vendor_id is required for tenant notifications.');
        }

        return VendorNotification::create([
            'vendor_id'  => $vendorId,
            'user_id'    => $userId,
            'type'       => $type,
            'title'      => $title,
            'message'    => $message,
            'data'       => $data ?? [],
            'is_read'    => false,
        ]);
    }

    /**
     * Notify all active users for a vendor (one row per user).
     *
     * @param  array<string, mixed>  $payload
     */
    public function notifyVendor(string $vendorId, string $type, array $payload): void
    {
        $title   = (string) ($payload['title'] ?? '');
        $message = isset($payload['message']) ? (string) $payload['message'] : null;
        $data    = isset($payload['data']) && is_array($payload['data']) ? $payload['data'] : [];
        $exclude = $payload['exclude_user_id'] ?? null;

        $users = User::query()
            ->where('vendor_id', $vendorId)
            ->where('is_active', true)
            ->when($exclude, fn ($q, $id) => $q->where('id', '!=', $id))
            ->get();

        if ($users->isEmpty()) {
            $users = User::query()
                ->where('vendor_id', $vendorId)
                ->where('is_active', true)
                ->get();
        }

        foreach ($users as $user) {
            $this->createNotification($vendorId, $user->id, $type, $title, $message, $data);
        }
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    public function notifyUser(string $userId, string $type, array $payload): void
    {
        $user = User::query()->where('id', $userId)->where('is_active', true)->first();
        if (! $user || ! $user->vendor_id) {
            return;
        }

        $title   = (string) ($payload['title'] ?? '');
        $message = isset($payload['message']) ? (string) $payload['message'] : null;
        $data    = isset($payload['data']) && is_array($payload['data']) ? $payload['data'] : [];

        $this->createNotification($user->vendor_id, $userId, $type, $title, $message, $data);
    }
}
