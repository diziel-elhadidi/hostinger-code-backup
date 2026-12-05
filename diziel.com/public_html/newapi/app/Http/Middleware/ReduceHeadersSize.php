<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Reduce headers size to prevent "Request Header Or Cookie Too Large" errors
 * This middleware runs very early to reduce header size before nginx processes the request
 */
class ReduceHeadersSize
{
    /**
     * Handle an incoming request.
     */
    public function handle(Request $request, Closure $next): Response
    {
        // Get all headers
        $headers = $request->headers->all();
        $cookies = $request->cookies->all();
        
        // Calculate total size
        $totalSize = 0;
        foreach ($headers as $name => $values) {
            foreach ($values as $value) {
                $totalSize += strlen($name) + strlen($value);
            }
        }
        
        foreach ($cookies as $name => $value) {
            $totalSize += strlen($name) + strlen($value) + 50; // +50 for cookie metadata
        }
        
        // If total size is too large (more than 3KB), we need to clean cookies
        // But we can't modify request headers/cookies directly, so we'll handle it in response
        if ($totalSize > 3000 && !empty($cookies)) {
            // Process request
            $response = $next($request);
            
            // Remove large cookies from response
            $cookiesToRemove = [];
            foreach ($cookies as $name => $value) {
                $cookieSize = strlen($name) + strlen($value);
                if ($cookieSize > 500) {
                    $cookiesToRemove[] = $name;
                }
            }
            
            // Remove duplicate session cookies
            $sessionCookies = array_filter(array_keys($cookies), function($name) {
                return strpos($name, 'session') !== false || 
                       strpos($name, 'Session') !== false || 
                       strpos($name, 'laravel') !== false;
            });
            
            // Reindex array to ensure sequential keys
            $sessionCookies = array_values($sessionCookies);
            
            if (count($sessionCookies) > 1) {
                // Keep only the first one
                for ($i = 1; $i < count($sessionCookies); $i++) {
                    $cookiesToRemove[] = $sessionCookies[$i];
                }
            }
            
            // Clear cookies
            foreach ($cookiesToRemove as $cookieName) {
                $response->withoutCookie($cookieName, '/', null, null, false, true);
                $response->headers->removeCookie($cookieName, '/', null, null, false, true);
            }
            
            return $response;
        }
        
        return $next($request);
    }
}
