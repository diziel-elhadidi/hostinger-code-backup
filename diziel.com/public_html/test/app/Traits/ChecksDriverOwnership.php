<?php

namespace App\Traits;

use App\Helpers\ApiResponse;
use App\Models\Driver;
use Illuminate\Http\JsonResponse;

trait ChecksDriverOwnership
{
    use AuthorizesDriverAccess {
        AuthorizesDriverAccess::canAccessDriver as traitCanAccessDriver;
    }

    /**
     * Check if the authenticated user owns the driver profile or is a super admin.
     *
     * This method uses the AuthorizesDriverAccess trait's method with a non-nullable signature
     * for use in controllers where we know the driver exists.
     *
     * @param  Driver  $driver  The driver to check access for (non-nullable)
     * @return bool True if user owns the driver or is super admin, false otherwise
     */
    protected function canAccessDriver(Driver $driver): bool
    {
        // Use trait's method which accepts nullable, but we know driver is not null here
        return $this->traitCanAccessDriver($driver);
    }

    /**
     * Authorize driver access and return error response if unauthorized.
     *
     * @return JsonResponse|null Returns error response if unauthorized, null if authorized
     */
    protected function authorizeDriverAccess(Driver $driver): ?JsonResponse
    {
        $user = request()->user();

        if (! $user) {
            return ApiResponse::unauthorized(trans('messages.unauthorized'));
        }

        if (! $this->canAccessDriver($driver)) {
            return ApiResponse::forbidden(trans('messages.forbidden'));
        }

        return null;
    }
}
