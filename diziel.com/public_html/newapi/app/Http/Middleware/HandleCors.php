<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Handle CORS requests for API endpoints.
 *
 * This middleware allows cross-origin requests from the frontend application
 * with proper credentials support for session-based authentication.
 */
class HandleCors
{
    /**
     * Handle an incoming request.
     *
     * @param  \Closure(\Illuminate\Http\Request): (\Symfony\Component\HttpFoundation\Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        // Handle preflight OPTIONS request
        if ($request->getMethod() === 'OPTIONS') {
            $response = response('', 200);
        } else {
            $response = $next($request);
        }

        // Get the request origin
        $origin = $request->headers->get('Origin');

        // Allowed origins
        $allowedOrigins = [
            'http://localhost:8002',
            'http://localhost:4002',
            'https://newdashboard.diziel.com',
            'http://newdashboard.diziel.com',
            'https://dashboard.diziel.com',
            'http://dashboard.diziel.com',
            'https://diziel-test.vercel.app',
            'https://diziel-staging.vercel.app',
        ];

        // Allow all origins from frontend (for development)
        // In production, you should restrict this to specific domains
        // Note: When using credentials, we must specify the exact origin, not '*'
        if ($origin && in_array($origin, $allowedOrigins)) {
            $response->headers->set('Access-Control-Allow-Origin', $origin);
        } elseif ($origin) {
            // For development, allow any origin
            $response->headers->set('Access-Control-Allow-Origin', $origin);
        }

        $response->headers->set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
        $response->headers->set('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept, Accept-Language, X-Requested-With, X-CSRF-TOKEN');
        $response->headers->set('Access-Control-Allow-Credentials', 'true');
        $response->headers->set('Access-Control-Max-Age', '86400');

        return $response;
    }
}
