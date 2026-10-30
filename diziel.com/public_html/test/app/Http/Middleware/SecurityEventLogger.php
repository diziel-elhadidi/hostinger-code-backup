<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Middleware to log security events for monitoring and auditing.
 *
 * Logs:
 * - Failed authorization attempts
 * - Rate limit violations
 * - Suspicious activity patterns
 * - Authentication failures
 */
class SecurityEventLogger
{
    /**
     * Handle an incoming request.
     *
     * @param  \Closure(\Illuminate\Http\Request): (\Symfony\Component\HttpFoundation\Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        // Log security events based on response status codes
        $this->logSecurityEvents($request, $response);

        return $response;
    }

    /**
     * Log security events based on response status and context.
     */
    protected function logSecurityEvents(Request $request, Response $response): void
    {
        $statusCode = $response->getStatusCode();
        $requestId = $request->attributes->get('request_id', 'N/A');

        $logData = [
            'request_id' => $requestId,
            'method' => $request->method(),
            'uri' => $request->fullUrl(),
            'status_code' => $statusCode,
            'ip' => $request->ip(),
            'user_agent' => $request->userAgent(),
            'user_id' => $request->user()?->id,
            'user_type' => $request->user()?->type?->value,
            'timestamp' => now()->toIso8601String(),
        ];

        // Log unauthorized access attempts
        if ($statusCode === 401) {
            Log::warning('Unauthorized access attempt', $logData);
        }

        // Log forbidden access attempts (authorization failures)
        if ($statusCode === 403) {
            Log::warning('Forbidden access attempt', array_merge($logData, [
                'reason' => 'Authorization check failed',
                'route' => $request->route()?->getName(),
            ]));
        }

        // Log rate limit violations (429)
        if ($statusCode === 429) {
            Log::warning('Rate limit violation', array_merge($logData, [
                'reason' => 'Too many requests',
            ]));
        }

        // Log suspicious patterns (multiple 4xx errors)
        if ($statusCode >= 400 && $statusCode < 500) {
            $this->checkSuspiciousActivity($request, $logData);
        }
    }

    /**
     * Check for suspicious activity patterns.
     */
    protected function checkSuspiciousActivity(Request $request, array $logData): void
    {
        $ip = $request->ip();
        $key = "security_suspicious_{$ip}";

        // Use cache to track error count per IP
        $errorCount = cache()->increment($key, 1, now()->addMinutes(5));

        // If more than 5 errors in 5 minutes from same IP, log as suspicious
        if ($errorCount === 6) {
            Log::alert('Suspicious activity detected', array_merge($logData, [
                'reason' => 'Multiple failed requests from same IP',
                'error_count' => $errorCount,
            ]));
        }
    }
}

