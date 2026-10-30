<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Middleware to log request performance metrics.
 *
 * Logs:
 * - Request method and URI
 * - Response status code
 * - Execution time
 * - Memory usage
 * - User information (if authenticated)
 */
class LogRequestPerformance
{
    /**
     * Handle an incoming request.
     *
     * @param  \Closure(\Illuminate\Http\Request): (\Symfony\Component\HttpFoundation\Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $startTime = microtime(true);
        $startMemory = memory_get_usage();

        // Process the request
        $response = $next($request);

        $endTime = microtime(true);
        $endMemory = memory_get_usage();

        $executionTime = round(($endTime - $startTime) * 1000, 2); // Convert to milliseconds
        $memoryUsage = round(($endMemory - $startMemory) / 1024 / 1024, 2); // Convert to MB
        $requestId = $request->attributes->get('request_id', 'N/A');

        // Prepare log data
        $logData = [
            'request_id' => $requestId,
            'method' => $request->method(),
            'uri' => $request->fullUrl(),
            'status_code' => $response->getStatusCode(),
            'execution_time_ms' => $executionTime,
            'memory_usage_mb' => $memoryUsage,
            'ip' => $request->ip(),
            'user_agent' => $request->userAgent(),
            'user_id' => $request->user()?->id,
            'user_type' => $request->user()?->type?->value,
        ];

        // Log based on performance thresholds
        if ($executionTime > 1000) { // More than 1 second
            Log::warning('Slow request detected', $logData);
        } elseif ($executionTime > 500) { // More than 500ms
            Log::info('Request performance', $logData);
        } else {
            Log::debug('Request completed', $logData);
        }

        // Add performance headers (optional, for debugging)
        if (config('app.debug')) {
            $response->headers->set('X-Execution-Time', $executionTime.'ms');
            $response->headers->set('X-Memory-Usage', $memoryUsage.'MB');
        }

        return $response;
    }
}
