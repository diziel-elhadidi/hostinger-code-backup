<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Middleware to track requests with unique IDs for better debugging.
 *
 * Adds a unique request ID to each request that can be used for:
 * - Logging and debugging
 * - Tracing requests across services
 * - Performance monitoring
 */
class TrackRequestId
{
    /**
     * Handle an incoming request.
     *
     * @param  \Closure(\Illuminate\Http\Request): (\Symfony\Component\HttpFoundation\Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        // Generate or use existing request ID
        $requestId = $request->header('X-Request-ID') ?? Str::uuid()->toString();

        // Add request ID to request attributes for use in controllers/services
        $request->attributes->set('request_id', $requestId);

        // Process the request
        $response = $next($request);

        // Add request ID to response headers
        $response->headers->set('X-Request-ID', $requestId);

        // Add request ID to response if it's JSON
        if ($response->headers->get('Content-Type') === 'application/json' || str_contains($response->headers->get('Content-Type', ''), 'application/json')) {
            try {
                $content = json_decode($response->getContent(), true);
                if (is_array($content)) {
                    $content['request_id'] = $requestId;
                    $response->setContent(json_encode($content));
                }
            } catch (\Exception $e) {
                // If JSON decode fails, just add to headers (already done above)
                // Don't break the response
            }
        }

        return $response;
    }
}
