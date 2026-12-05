<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class DevAutoLogin
{
    public function handle(Request $request, Closure $next): Response
    {
        // Hard stop — this middleware must never run outside local.
        abort_unless(app()->environment('local'), 403, 'DevAutoLogin is disabled outside local environment.');

        if (! $request->user()) {
            $user = User::whereNotNull('vendor_id')->first();

            abort_unless($user, 500, 'DevAutoLogin: no seeded user with a vendor_id found. Run php artisan db:seed.');

            // Set user on both the request resolver and the sanctum guard
            // so that $request->user() and auth()->user() both return it.
            $request->setUserResolver(fn ($guard = null) => $user);
            auth()->guard('sanctum')->setUser($user);
        }

        return $next($request);
    }
}
