<?php

namespace App\Http\Controllers\User;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\User\StoreUserRequest;
use App\Http\Requests\User\UpdateUserRequest;
use App\Http\Resources\User\UserCollection;
use App\Http\Resources\User\UserResource;
use App\Models\User;
use App\Services\User\UserService;
use Illuminate\Http\JsonResponse;
use OpenApi\Attributes as OA;

/**
 * Controller for managing users.
 *
 * Handles CRUD operations for users. All operations require SuperAdmin access.
 */
class UserController extends Controller
{
    public function __construct(
        private readonly UserService $userService
    ) {}

    #[OA\Get(
        path: '/users',
        summary: 'Get all users',
        description: 'Retrieve a paginated list of all users. Only SuperAdmins can access this endpoint. Results are ordered by creation date (latest first). Supports filtering by name (partial match), email (partial match), type (exact match: user, driver, superAdmin), and phone (partial match). If no type filter is provided, only regular users (type: user) are returned by default. Supports both per_page and limit parameters (limit takes precedence). Eager loads driver relationship for consistency. Results are paginated with configurable page size.',
        tags: ['Users'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'page',
                in: 'query',
                description: 'Page number for pagination (default: 1)',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1, minimum: 1)
            ),
            new OA\Parameter(
                name: 'per_page',
                in: 'query',
                description: 'Number of items per page (default: 15). Ignored if limit is provided.',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 15, minimum: 1, maximum: 100)
            ),
            new OA\Parameter(
                name: 'limit',
                in: 'query',
                description: 'Alias for per_page. Takes precedence over per_page if both are provided.',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 50, minimum: 1, maximum: 100)
            ),
            new OA\Parameter(
                name: 'name',
                in: 'query',
                description: 'Filter by name (partial match, case-insensitive)',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'John')
            ),
            new OA\Parameter(
                name: 'email',
                in: 'query',
                description: 'Filter by email (partial match, case-insensitive)',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'john@example.com')
            ),
            new OA\Parameter(
                name: 'type',
                in: 'query',
                description: 'Filter by user type (exact match). If not provided, defaults to "user" type only.',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['user', 'driver', 'superAdmin'], example: 'user')
            ),
            new OA\Parameter(
                name: 'phone',
                in: 'query',
                description: 'Filter by phone (partial match)',
                required: false,
                schema: new OA\Schema(type: 'string', example: '+1234567890')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Users retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Users retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(
                                    property: 'data',
                                    type: 'array',
                                    items: new OA\Items(ref: '#/components/schemas/User')
                                ),
                                new OA\Property(property: 'current_page', type: 'integer'),
                                new OA\Property(property: 'per_page', type: 'integer'),
                                new OA\Property(property: 'total', type: 'integer'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Permission required: users.view'),
        ]
    )]
    public function index(): JsonResponse
    {
        // Support both 'per_page' and 'limit' parameters (limit takes precedence)
        $perPage = request()->get('limit', 15);
        $users = $this->userService->getAll((int) $perPage);

        return ApiResponse::success(
            new UserCollection($users),
            'messages.users_retrieved_successfully'
        );
    }

    #[OA\Post(
        path: '/users',
        summary: 'Create a new user',
        tags: ['Users'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(
                    required: ['name', 'email', 'password', 'password_confirmation', 'type'],
                    properties: [
                        new OA\Property(property: 'name', type: 'string', example: 'John Doe'),
                        new OA\Property(property: 'email', type: 'string', format: 'email', example: 'john@example.com'),
                        new OA\Property(property: 'password', type: 'string', format: 'password', example: 'password123'),
                        new OA\Property(property: 'password_confirmation', type: 'string', format: 'password', example: 'password123'),
                        new OA\Property(property: 'type', type: 'string', enum: ['user', 'driver', 'superAdmin'], example: 'user'),
                        new OA\Property(property: 'phone', type: 'string', nullable: true, example: '+1234567890'),
                        new OA\Property(property: 'photo', type: 'string', format: 'binary', nullable: true, description: 'User photo (JPEG, PNG, GIF, WEBP, max 5MB)'),
                        new OA\Property(property: 'date_of_birth', type: 'string', format: 'date', nullable: true),
                        new OA\Property(property: 'gender', type: 'string', enum: ['male', 'female', 'other'], nullable: true),
                        new OA\Property(property: 'address', type: 'string', nullable: true),
                        new OA\Property(property: 'city', type: 'string', nullable: true),
                        new OA\Property(property: 'state', type: 'string', nullable: true),
                        new OA\Property(property: 'postal_code', type: 'string', nullable: true),
                        new OA\Property(property: 'country', type: 'string', nullable: true),
                        new OA\Property(property: 'role_ids', type: 'array', items: new OA\Items(type: 'integer'), nullable: true, description: 'Array of role IDs to assign to the user'),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'User created successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'User created successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/User'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function store(StoreUserRequest $request): JsonResponse
    {
        $data = $request->validated();
        $photo = $request->file('photo');

        $user = $this->userService->create($data, $photo);

        return ApiResponse::created(new UserResource($user), 'messages.user_created_successfully');
    }

    #[OA\Get(
        path: '/users/{user}',
        summary: 'Get a specific user',
        tags: ['Users'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'user',
                in: 'path',
                required: true,
                description: 'User ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'User retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'User retrieved successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/User'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Permission required: users.view'),
            new OA\Response(response: 404, description: 'User not found'),
        ]
    )]
    public function show(User $user): JsonResponse
    {
        $user = $this->userService->getById($user->id);

        return ApiResponse::success(new UserResource($user), 'messages.user_retrieved_successfully');
    }

    #[OA\Post(
        path: '/users/{user}',
        summary: 'Update a user',
        description: 'Update user profile. Users can update their own profile. SuperAdmins can update any user and can also change the user type.',
        tags: ['Users'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'user',
                in: 'path',
                required: true,
                description: 'User ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(
                    properties: [
                        new OA\Property(property: 'name', type: 'string', example: 'John Doe'),
                        new OA\Property(property: 'email', type: 'string', format: 'email', example: 'john@example.com'),
                        new OA\Property(property: 'type', type: 'string', enum: ['user', 'driver', 'superAdmin'], nullable: true, description: 'User type (SuperAdmin only)'),
                        new OA\Property(property: 'phone', type: 'string', nullable: true),
                        new OA\Property(property: 'photo', type: 'string', format: 'binary', nullable: true, description: 'User photo (JPEG, PNG, GIF, WEBP, max 5MB)'),
                        new OA\Property(property: 'date_of_birth', type: 'string', format: 'date', nullable: true),
                        new OA\Property(property: 'gender', type: 'string', enum: ['male', 'female', 'other'], nullable: true),
                        new OA\Property(property: 'address', type: 'string', nullable: true),
                        new OA\Property(property: 'city', type: 'string', nullable: true),
                        new OA\Property(property: 'state', type: 'string', nullable: true),
                        new OA\Property(property: 'postal_code', type: 'string', nullable: true),
                        new OA\Property(property: 'country', type: 'string', nullable: true),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'User updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'User updated successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/User'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - Users can only update their own profile. SuperAdmins can update any user.'),
            new OA\Response(response: 404, description: 'User not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function update(UpdateUserRequest $request, User $user): JsonResponse
    {
        $data = $request->validated();
        $photo = $request->file('photo');

        $user = $this->userService->update($user, $data, $photo);

        return ApiResponse::success(new UserResource($user), 'messages.user_updated_successfully');
    }

    #[OA\Delete(
        path: '/users/{user}',
        summary: 'Delete a user',
        tags: ['Users'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'user',
                in: 'path',
                required: true,
                description: 'User ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 204,
                description: 'User deleted successfully'
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 404, description: 'User not found'),
            new OA\Response(response: 422, description: 'Cannot delete super admin user'),
        ]
    )]
    public function destroy(User $user): JsonResponse
    {
        $this->userService->delete($user);

        return ApiResponse::noContent();
    }
}
