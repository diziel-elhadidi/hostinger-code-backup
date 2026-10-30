<?php

namespace App\Traits;

use App\Models\Driver;
use Illuminate\Support\Facades\Auth;

trait AuthorizesDriverAccess
{
    /**
     * Check if the authenticated user can access the driver.
     *
     * Allows access if:
     * - User is a driver and owns the profile, OR
     * - User is a super admin
     *
     * @param  Driver|null  $driver  The driver to check access for
     * @return bool True if user can access the driver
     */
    protected function canAccessDriver(?Driver $driver): bool
    {
        $user = Auth::user();

        if (! $user || ! $driver) {
            return false;
        }

        $isOwnProfile = $user->isDriver() && $user->driver?->id === $driver->id;

        return $isOwnProfile || $user->isSuperAdmin();
    }
}
