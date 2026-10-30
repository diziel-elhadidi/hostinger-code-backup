<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Reduce request size to prevent "Request Header Or Cookie Too Large" errors
 * This middleware runs BEFORE processing to reduce headers early
 */
class ReduceRequestSize
{
    /**
     * Handle an incoming request.
     */
    public function handle(Request $request, Closure $next): Response
    {
        // Get request headers size
        $headersSize = 0;
        foreach ($request->headers->all() as $name => $values) {
            foreach ($values as $value) {
                $headersSize += strlen($name) + strlen($value);
            }
        }
        
        // Get cookies size
        $cookiesSize = 0;
        foreach ($request->cookies->all() as $name => $value) {
            $cookiesSize += strlen($name) + strlen($value) + 50; // +50 for metadata
        }
        
        $totalSize = $headersSize + $cookiesSize;
        
        // If total size is too large (more than 3KB), process response to clear cookies
        if ($totalSize > 3000) {
            $response = $next($request);
            
            // Clear all cookies except essential ones
            $essentialCookies = ['XSRF-TOKEN']; // Keep CSRF token
            
            foreach ($request->cookies->all() as $name => $value) {
                if (!in_array($name, $essentialCookies)) {
                    $response->withoutCookie($name, '/', null, null, false, true);
                    $response->headers->removeCookie($name, '/', null, null, false, true);
                }
            }
            
            return $response;
        }
        
        return $next($request);
    }
}
