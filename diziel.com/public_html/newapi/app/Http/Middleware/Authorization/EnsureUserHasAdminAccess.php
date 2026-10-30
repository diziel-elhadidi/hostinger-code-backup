<?php

namespace App\Http\Middleware\Authorization;

use App\Helpers\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Middleware to ensure the authenticated user has admin access (SuperAdmin or organization staff: TenantAdmin / Admin).
 *
 * Usage in routes:
 * Route::get('/admin/dashboard')->middleware('adminAccess');
 */
class EnsureUserHasAdminAccess
{
    /**
     * Handle an incoming request.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user || ! $user->hasAdminAccess()) {
            $this->logAuthorizationFailure($request, $user, 'Admin access required (SuperAdmin or organization staff)');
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

        Log::warning('Authorization failure: Admin access required', [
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
