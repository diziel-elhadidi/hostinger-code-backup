<?php

namespace App\Http\Controllers\User;

use App\Helpers\ApiResponse;
use App\Helpers\ImageUrlHelper;
use App\Http\Controllers\Controller;
use App\Http\Requests\User\UploadUserNationalIdRequest;
use App\Http\Requests\User\VerifyUserNationalIdRequest;
use App\Http\Resources\User\UserResource;
use App\Models\User;
use App\Services\User\UserNationalIdService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

class UserNationalIdController extends Controller
{
    public function __construct(
        private readonly UserNationalIdService $nationalIdService
    ) {}

    #[OA\Get(
        path: '/user/national-id',
        summary: 'National ID verification status (current user)',
        description: 'Returns national ID verification status and image URLs for the authenticated app user. Use after login to drive the verification UI.',
        tags: ['User National ID'],
        security: [['session' => []]],
        responses: [
            new OA\Response(
                response: 200,
                description: 'OK',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'id_verification_status', type: 'string', enum: ['not_submitted', 'pending', 'verified', 'rejected']),
                                new OA\Property(property: 'national_id_front_url', type: 'string', nullable: true),
                                new OA\Property(property: 'national_id_back_url', type: 'string', nullable: true),
                                new OA\Property(property: 'id_rejection_reason', type: 'string', nullable: true),
                                new OA\Property(property: 'id_verified_at', type: 'string', format: 'date-time', nullable: true),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
        ]
    )]
    public function show(Request $request): JsonResponse
    {
        $user = $request->user();
        $user->loadMissing(['idVerifier:id,name,email']);

        return ApiResponse::success($this->nationalIdPayload($user), 'messages.national_id_status_retrieved');
    }

    #[OA\Post(
        path: '/user/national-id',
        summary: 'Upload national ID front and back (current user)',
        description: 'Uploads both sides of the national ID card. Sets status to pending until an admin approves from the dashboard. Allowed formats: JPEG, PNG, WEBP, HEIC, PDF. Max 10MB per file.',
        tags: ['User National ID'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(
                    required: ['front_image', 'back_image'],
                    properties: [
                        new OA\Property(property: 'front_image', type: 'string', format: 'binary', description: 'Front side of national ID'),
                        new OA\Property(property: 'back_image', type: 'string', format: 'binary', description: 'Back side of national ID'),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Uploaded; status is pending',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/User'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function store(UploadUserNationalIdRequest $request): JsonResponse
    {
        $user = $request->user();

        if (! $user->isUser()) {
            return ApiResponse::forbidden(trans('messages.forbidden'));
        }

        $user = $this->nationalIdService->upload(
            $user,
            $request->file('front_image'),
            $request->file('back_image')
        );

        return ApiResponse::success(new UserResource($user), 'messages.national_id_uploaded_successfully');
    }

    #[OA\Post(
        path: '/users/{user}/verify',
        operationId: 'usersVerifyIdentity',
        summary: 'Verify user national ID (admin) — short path',
        description: 'Alias of `POST /users/{user}/national-id/verify`. Approve or reject app user identity verification. **Admin session** (`adminAccess`). `{}` to approve, `{"rejection_reason":"..."}` to reject. Requires both ID images uploaded.',
        tags: ['Users', 'User National ID'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'user', in: 'path', required: true, schema: new OA\Schema(type: 'integer')),
        ],
        requestBody: new OA\RequestBody(
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'rejection_reason', type: 'string', nullable: true, maxLength: 1000, description: 'If set, the request is treated as rejection'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Updated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'User not found'),
        ]
    )]
    #[OA\Post(
        path: '/users/{user}/national-id/verify',
        operationId: 'usersNationalIdVerify',
        summary: 'Verify user national ID (admin)',
        description: 'Same as **POST /users/{user}/verify**. Approve or reject app user identity verification. **Admin session required** (`adminAccess`). Send empty JSON `{}` to approve. Send `{"rejection_reason": "..."}` to reject. If both ID card images were uploaded, they must exist; otherwise the API returns 422 until the user uploads via `POST /auth/upload-national-id` or `POST /user/national-id` (when logged in).',
        tags: ['Users', 'User National ID'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'user', in: 'path', required: true, schema: new OA\Schema(type: 'integer')),
        ],
        requestBody: new OA\RequestBody(
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'rejection_reason', type: 'string', nullable: true, maxLength: 1000, description: 'If set, the request is treated as rejection'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Updated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'User not found'),
        ]
    )]
    public function verify(VerifyUserNationalIdRequest $request, User $user): JsonResponse
    {
        $organizationId = $request->user()?->organizationScopeId();
        if ($organizationId !== null) {
            $scoped = User::query()->forOrganization($organizationId)->whereKey($user->id)->exists();
            if (! $scoped) {
                return ApiResponse::notFound(trans('messages.not_found'));
            }
        }

        if (! $user->isUser()) {
            return ApiResponse::forbidden(trans('messages.forbidden'));
        }

        if (! $user->national_id_front_path || ! $user->national_id_back_path) {
            return ApiResponse::error('messages.national_id_not_uploaded', null, 422);
        }

        $user = $this->nationalIdService->verify(
            $user,
            $request->user()->id,
            $request->input('rejection_reason')
        );

        return ApiResponse::success(new UserResource($user), 'messages.national_id_verification_updated');
    }

    #[OA\Get(
        path: '/users/{user}/national-id/front',
        summary: 'Download national ID front image (admin)',
        tags: ['Users', 'User National ID'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'user', in: 'path', required: true, schema: new OA\Schema(type: 'integer')),
        ],
        responses: [
            new OA\Response(response: 200, description: 'File stream'),
            new OA\Response(response: 404, description: 'Not found'),
        ]
    )]
    public function downloadFront(Request $request, User $user)
    {
        return $this->download($request, $user, 'front');
    }

    #[OA\Get(
        path: '/users/{user}/national-id/back',
        summary: 'Download national ID back image (admin)',
        tags: ['Users', 'User National ID'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'user', in: 'path', required: true, schema: new OA\Schema(type: 'integer')),
        ],
        responses: [
            new OA\Response(response: 200, description: 'File stream'),
            new OA\Response(response: 404, description: 'Not found'),
        ]
    )]
    public function downloadBack(Request $request, User $user)
    {
        return $this->download($request, $user, 'back');
    }

    /**
     * @return \Symfony\Component\HttpFoundation\StreamedResponse|JsonResponse
     */
    private function download(Request $request, User $user, string $side)
    {
        if (! $request->user()?->hasAdminAccess()) {
            return ApiResponse::forbidden(trans('messages.forbidden'));
        }

        $organizationId = $request->user()?->organizationScopeId();
        if ($organizationId !== null) {
            $scoped = User::query()->forOrganization($organizationId)->whereKey($user->id)->exists();
            if (! $scoped) {
                return ApiResponse::notFound(trans('messages.not_found'));
            }
        }

        if (! $user->isUser()) {
            return ApiResponse::forbidden(trans('messages.forbidden'));
        }

        return $this->nationalIdService->download($user, $side);
    }

    /**
     * @return array<string, mixed>
     */
    private function nationalIdPayload(User $user): array
    {
        return [
            'id_verification_status' => $user->id_verification_status?->value,
            'national_id_front_url' => ImageUrlHelper::normalize($user->national_id_front_path),
            'national_id_back_url' => ImageUrlHelper::normalize($user->national_id_back_path),
            'id_rejection_reason' => $user->id_rejection_reason,
            'id_verified_at' => $user->id_verified_at?->toIso8601String(),
        ];
    }
}
