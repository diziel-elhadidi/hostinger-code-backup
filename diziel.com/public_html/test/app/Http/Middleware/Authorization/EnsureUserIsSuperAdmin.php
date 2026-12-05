<?php

namespace App\Http\Middleware\Authorization;

use App\Helpers\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Middleware to ensure the authenticated user is a super admin.
 *
 * Usage in routes:
 * Route::get('/admin')->middleware('superAdmin');
 */
class EnsureUserIsSuperAdmin
{
    /**
     * Handle an incoming request.
     *
     * @param  Request  $request  The incoming request
     * @param  Closure  $next  The next middleware in the pipeline
     * @return Response Returns 403 Forbidden if user is not a super admin
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user || ! $user->isSuperAdmin()) {
            $this->logAuthorizationFailure($request, $user, 'SuperAdmin access required');
            return ApiResponse::forbidden(trans('messages.forbidden'));
        }

        return $next($request);
    }

    /**
     * Log authorization failure for security monitoring.
     */
    protected function logAuthorizationFailure(Request $request, $user, string $reason): void
    {
        $requestId = $request->attributes->get('request_id', 'N/A');

        Log::warning('Authorization failure: SuperAdmin access required', [
            'request_id' => $requestId,
            'method' => $request->method(),
            'uri' => $request->fullUrl(),
            'ip' => $request->ip(),
            'user_agent' => $request->userAgent(),
            'user_id' => $user?->id,
            'user_type' => $user?->type?->value,
            'reason' => $reason,
            'timestamp' => now()->toIso8601String(),
        ]);
    }
}
