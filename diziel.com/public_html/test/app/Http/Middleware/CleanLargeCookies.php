<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Clean large cookies to prevent "Request Header Or Cookie Too Large" errors
 * This middleware runs BEFORE the request is processed to clean cookies early
 */
class CleanLargeCookies
{
    /**
     * Handle an incoming request.
     */
    public function handle(Request $request, Closure $next): Response
    {
        // Get all cookies from the request
        $cookies = $request->cookies->all();
        
        if (empty($cookies)) {
            return $next($request);
        }
        
        // Calculate total cookie size
        $totalSize = 0;
        foreach ($cookies as $name => $value) {
            $totalSize += strlen($name) + strlen($value) + 50; // +50 for cookie metadata
        }
        
        // If cookies are too large (more than 3KB), clean them
        // Nginx default limit is usually 4KB-8KB for headers
        if ($totalSize > 3000) {
            $cookiesToRemove = [];
            $laravelSessions = [];
            
            foreach ($cookies as $name => $value) {
                $cookieSize = strlen($name) + strlen($value);
                
                // Remove very large individual cookies (more than 500 bytes)
                if ($cookieSize > 500) {
                    $cookiesToRemove[] = $name;
                }
                
                // Collect Laravel session cookies
                if (strpos($name, 'session') !== false || strpos($name, 'Session') !== false || strpos($name, 'laravel') !== false) {
                    $laravelSessions[$name] = $cookieSize;
                }
            }
            
            // If multiple Laravel sessions, keep only the largest (most recent)
            if (count($laravelSessions) > 1) {
                arsort($laravelSessions);
                $keepSession = array_key_first($laravelSessions);
                foreach (array_keys($laravelSessions) as $sessionName) {
                    if ($sessionName !== $keepSession) {
                        $cookiesToRemove[] = $sessionName;
                    }
                }
            }
            
            // Process the request first
            $response = $next($request);
            
            // Clear cookies in response
            foreach ($cookiesToRemove as $cookieName) {
                // Remove cookie with all possible paths and domains
                $response->withoutCookie($cookieName, '/', null, null, false, true);
                $response->headers->removeCookie($cookieName, '/', null, null, false, true);
            }
            
            return $response;
        }
        
        return $next($request);
    }
}
