<?php

namespace App\Http\Middleware\Authorization;

use App\Enums\User\IdVerificationStatus;
use App\Helpers\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Blocks regular app users (UserType::User) until national ID images are approved by an admin.
 * Drivers, admins, and other account types are not affected.
 */
class EnsureRegularUserIdVerified
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user || ! $user->isUser()) {
            return $next($request);
        }

        if ($this->shouldBypass($request)) {
            return $next($request);
        }

        if ($user->id_verification_status === IdVerificationStatus::Verified) {
            return $next($request);
        }

        return ApiResponse::error(
            'messages.user_id_verification_required',
            [
                'id_verification_status' => $user->id_verification_status?->value ?? IdVerificationStatus::NotSubmitted->value,
            ],
            Response::HTTP_FORBIDDEN
        );
    }

    private function shouldBypass(Request $request): bool
    {
        $path = $request->path();

        if (str_starts_with($path, 'api/v1/auth/')) {
            return true;
        }

        if ($path === 'api/v1/user/national-id') {
            return true;
        }

        if ($request->isMethod('POST') && preg_match('#^api/v1/users/\d+$#', $path)) {
            return true;
        }

        return false;
    }
}
