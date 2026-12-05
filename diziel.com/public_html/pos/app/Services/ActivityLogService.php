<?php

namespace App\Services;

use App\Models\ActivityLog;
use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Request;

class ActivityLogService
{
    /**
     * Backward-compatible logger used by existing modules.
     */
    public function log(string $action, Model $entity, User $user, array $old = [], array $new = []): void
    {
        $this->writeActivityLog(
            userId: $user->id,
            vendorId: $user->vendor_id,
            action: $action,
            referenceType: $entity->getMorphClass(),
            referenceId: (string) $entity->getKey(),
        );

        $this->writeLegacyAuditLog([
            'vendor_id'      => $user->vendor_id,
            'user_id'        => $user->id,
            'action'         => $action,
            'auditable_type' => $entity->getMorphClass(),
            'auditable_id'   => $entity->getKey(),
            'old_values'     => $old ?: null,
            'new_values'     => $new ?: null,
            'ip_address'     => Request::ip(),
            'created_at'     => now(),
        ]);
    }

    /**
     * New simple API for authentication/session/security logs.
     */
    public function logAction(
        User $user,
        string $action,
        ?string $referenceType = null,
        ?string $referenceId = null
    ): void {
        $referenceType ??= User::class;
        $referenceId ??= $user->id;

        $this->writeActivityLog(
            userId: $user->id,
            vendorId: $user->vendor_id,
            action: $action,
            referenceType: $referenceType,
            referenceId: $referenceId,
        );

        $this->writeLegacyAuditLog([
            'vendor_id'      => $user->vendor_id,
            'user_id'        => $user->id,
            'action'         => $action,
            'auditable_type' => $referenceType,
            'auditable_id'   => $referenceId,
            'old_values'     => null,
            'new_values'     => null,
            'ip_address'     => Request::ip(),
            'created_at'     => now(),
        ]);
    }

    private function writeActivityLog(
        ?string $userId,
        string $vendorId,
        string $action,
        ?string $referenceType = null,
        ?string $referenceId = null
    ): void {
        ActivityLog::create([
            'user_id' => $userId,
            'vendor_id' => $vendorId,
            'action' => $action,
            'reference_type' => $referenceType,
            'reference_id' => $referenceId,
            'ip_address' => Request::ip(),
            'user_agent' => Request::userAgent(),
            'created_at' => now(),
        ]);
    }

    /**
     * Keep legacy audit table updated for compatibility consumers.
     *
     * @param array<string, mixed> $payload
     */
    private function writeLegacyAuditLog(array $payload): void
    {
        AuditLog::create($payload);
    }
}
