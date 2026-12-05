<?php

namespace App\Http\Middleware\Authorization;

use App\Enums\UserType;
use App\Helpers\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Middleware to ensure the authenticated user has one of the specified user types.
 *
 * Usage in routes:
 * Route::get('/example')->middleware('userType:driver,superAdmin');
 */
class EnsureUserType
{
    /**
     * Handle an incoming request.
     *
     * @param  Request  $request  The incoming request
     * @param  Closure  $next  The next middleware in the pipeline
     * @param  string  ...$types  The allowed user types (e.g., 'user', 'driver', 'superAdmin')
     */
    public function handle(Request $request, Closure $next, string ...$types): Response
    {
        $user = $request->user();

        if (! $user) {
            return ApiResponse::unauthorized(trans('messages.unauthorized'));
        }

        $allowedTypes = [];
        foreach ($types as $type) {
            $userType = UserType::tryFrom($type);
            if ($userType === null) {
                // Invalid user type provided in middleware - deny access
                return ApiResponse::forbidden(trans('messages.forbidden'));
            }
            $allowedTypes[] = $userType;
        }

        if (! in_array($user->type, $allowedTypes, true)) {
            $this->logAuthorizationFailure($request, $user, $allowedTypes);
            return ApiResponse::forbidden(trans('messages.forbidden'));
        }

        return $next($request);
    }

    /**
     * Log authorization failure for security monitoring.
     *
     * @param  array<UserType>  $allowedTypes
     */
    protected function logAuthorizationFailure(Request $request, $user, array $allowedTypes): void
    {
        $requestId = $request->attributes->get('request_id', 'N/A');
        $allowedTypesStr = implode(', ', array_map(fn ($type) => $type->value, $allowedTypes));

        Log::warning('Authorization failure: Invalid user type', [
            'request_id' => $requestId,
            'method' => $request->method(),
            'uri' => $request->fullUrl(),
            'ip' => $request->ip(),
            'user_agent' => $request->userAgent(),
            'user_id' => $user?->id,
            'user_type' => $user?->type?->value,
            'allowed_types' => $allowedTypesStr,
            'reason' => 'User type does not match required types',
            'timestamp' => now()->toIso8601String(),
        ]);
    }
}
