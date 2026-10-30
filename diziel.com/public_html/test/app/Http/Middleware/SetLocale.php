<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SetLocale
{
    /**
     * Handle an incoming request.
     *
     * @param  \Closure(\Illuminate\Http\Request): (\Symfony\Component\HttpFoundation\Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        // Query parameter takes precedence over Accept-Language header
        $locale = $request->input('locale') ?? $request->header('Accept-Language', config('app.locale'));

        // Extract language code (e.g., 'en-US' -> 'en', 'ar-SA' -> 'ar')
        $locale = strtolower(substr($locale, 0, 2));

        // Validate locale (only allow 'ar' and 'en')
        if (! in_array($locale, ['ar', 'en'], true)) {
            $locale = config('app.locale');
        }

        app()->setLocale($locale);

        return $next($request);
    }
}
