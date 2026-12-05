<?php

namespace App\Http\Controllers\Auth;

use App\Enums\UserType;
use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\ApiLoginRequest;
use App\Http\Requests\Auth\RegisterWithOtpRequest;
use App\Http\Requests\Auth\SendOtpRequest;
use App\Http\Requests\Auth\UpdateFcmTokenRequest;
use App\Http\Requests\Auth\VerifyOtpRequest;
use App\Http\Resources\User\UserResource;
use App\Models\User;
use App\Services\Otp\OtpService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use OpenApi\Attributes as OA;

class AuthController extends Controller
{
    public function __construct(
        private readonly OtpService $otpService
    ) {}

    #[OA\Post(
        path: '/auth/send-otp',
        summary: 'Send OTP to phone number',
        description: 'Send a 4-digit OTP code to the provided phone number for user authentication. This is the first step in the OTP-based authentication flow. If the phone number is already registered, an OTP will be sent for login. If not registered, a temporary user record is created and the OTP can be used for registration. The OTP expires after 10 minutes. This endpoint is rate-limited to 5 requests per minute per IP address. OTP code is sent via SMS to the provided phone number.',
        tags: ['Authentication'],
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
            content: new OA\JsonContent(
                required: ['phone'],
                properties: [
                    new OA\Property(property: 'phone', type: 'string', example: '01234567890', description: 'Phone number (10-20 characters). Country code is optional - can include + for country code, -, spaces, parentheses'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'OTP sent successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'OTP sent successfully'),
                        new OA\Property(property: 'data', type: 'object', properties: [
                            new OA\Property(property: 'phone', type: 'string', example: '01234567890'),
                            new OA\Property(property: 'otp_code', type: 'string', example: '1234', description: 'OTP code (sent via SMS - shown only in development mode)'),
                        ]),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Validation error - Invalid phone number format'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (5 requests per minute)'),
        ]
    )]
    public function sendOtp(SendOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;

        // Find user by phone or create a temporary user record
        $user = User::firstOrNew(['phone' => $phone]);

        // If user doesn't exist, set default values
        if (! $user->exists) {
            $user->type = UserType::User;
            $user->save();
        }

        // Send OTP
        $otpResult = $this->otpService->sendOtp($user);
        $otpCode = $otpResult['otp'];
        $smsSent = $otpResult['sms_sent'];

        // Check if SMS was sent successfully
        if (!$smsSent) {
            return ApiResponse::error(
                'messages.otp_sms_failed',
                ['phone' => $phone],
                500
            );
        }

        // Return OTP only in development mode for testing
        return ApiResponse::success([
            'phone' => $phone,
        ], 'messages.otp_sent_successfully');
    }

    #[OA\Post(
        path: '/auth/login',
        summary: 'Login with phone and password',
        description: 'Authenticate a user using phone number and password. After successful authentication, a session is created and the session cookie is returned. This endpoint is rate-limited to 5 requests per minute per IP address.',
        tags: ['Authentication'],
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
            content: new OA\JsonContent(
                required: ['phone', 'password'],
                properties: [
                    new OA\Property(property: 'phone', type: 'string', example: '01234567890', description: 'User phone number (10-20 characters). Country code is optional - can include + for country code, -, spaces, parentheses'),
                    new OA\Property(property: 'password', type: 'string', format: 'password', example: 'password123', description: 'User password'),
                    new OA\Property(property: 'remember', type: 'boolean', example: false, description: 'Remember user session'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Login successful. User is authenticated and session cookie is set.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Login successful'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/User'),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Invalid credentials or validation error'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (5 requests per minute)'),
        ]
    )]
    public function login(ApiLoginRequest $request): JsonResponse
    {
        $password = $request->password;
        $remember = $request->boolean('remember', false);

        // Find user by phone or email
        $user = null;
        if ($request->has('phone')) {
            $user = User::where('phone', $request->phone)->first();
        } elseif ($request->has('email')) {
            $user = User::where('email', $request->email)->first();
        }

        // Check if user exists, has a password, and password is correct
        if (! $user || ! $user->password || ! Hash::check($password, $user->password)) {
            $field = $request->has('phone') ? 'phone' : 'email';
            throw ValidationException::withMessages([
                $field => ['messages.credentials_incorrect'],
            ]);
        }

        // Log in the user
        Auth::login($user, $remember);
        $request->session()->regenerate();

        return ApiResponse::success(
            new UserResource($request->user()),
            'messages.login_successful'
        );
    }

    #[OA\Post(
        path: '/auth/verify-otp',
        summary: 'Verify OTP and login (optional step)',
        description: 'Verify the OTP code sent to the phone number. This is an optional step in the registration flow. If the phone number is already registered (has name), the user will be automatically logged in and the OTP will be cleared. If not registered, the OTP verification will be successful but the OTP will NOT be cleared (so it can be used in the register endpoint). The OTP expires after 10 minutes. This endpoint is rate-limited to 5 requests per minute per IP address. Note: You can skip this step and go directly to /auth/register after sending OTP.',
        tags: ['Authentication'],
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
            content: new OA\JsonContent(
                required: ['phone', 'otp_code'],
                properties: [
                    new OA\Property(property: 'phone', type: 'string', example: '01234567890', description: 'Phone number (10-20 characters). Country code is optional - can include + for country code, -, spaces, parentheses'),
                    new OA\Property(property: 'otp_code', type: 'string', example: '1234', description: '4-digit OTP code'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'OTP verified successfully. User logged in if already registered.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'OTP verified successfully'),
                        new OA\Property(property: 'data', type: 'object', properties: [
                            new OA\Property(property: 'user', ref: '#/components/schemas/User', nullable: true, description: 'User data if already registered, null if needs registration'),
                            new OA\Property(property: 'is_registered', type: 'boolean', example: true, description: 'Whether the user is already registered'),
                        ]),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Invalid OTP code or OTP expired'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (5 requests per minute)'),
        ]
    )]
    public function verifyOtp(VerifyOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $otpCode = $request->otp_code;

        $user = User::where('phone', $phone)->first();

        if (! $user) {
            throw ValidationException::withMessages([
                'phone' => ['messages.user_not_found'],
            ]);
        }

        // Check if user is registered (has name)
        $isRegistered = ! empty($user->name);

        // Verify OTP (don't clear if user is not registered - they need it for registration)
        if (! $this->otpService->verifyOtp($user, $otpCode, $isRegistered)) {
            throw ValidationException::withMessages([
                'otp_code' => ['messages.invalid_otp'],
            ]);
        }

        // If user is registered, log them in
        if ($isRegistered) {
            Auth::login($user);
            $request->session()->regenerate();

            return ApiResponse::success([
                'user' => new UserResource($user),
                'is_registered' => true,
            ], 'messages.otp_verified_successfully');
        }

        // If not registered, return success but indicate registration is needed
        // OTP is NOT cleared, so user can use it in register endpoint
        return ApiResponse::success([
            'user' => null,
            'is_registered' => false,
        ], 'messages.otp_verified_please_register');
    }

    #[OA\Post(
        path: '/auth/register',
        summary: 'Register a new user with OTP',
        description: 'Complete user registration using phone number, password, and verified OTP. This is the final step in the registration flow. The user must have received an OTP via /auth/send-otp first. The operation is performed within a database transaction. The user is created with type "user" (not driver or admin). After successful registration, the user is automatically logged in (session created) and the session cookie is returned. The OTP is cleared after successful registration. This endpoint is rate-limited to 5 requests per minute per IP address. Phone numbers must be unique.',
        tags: ['Authentication'],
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
            content: new OA\JsonContent(
                required: ['name', 'phone', 'password', 'otp_code'],
                properties: [
                    new OA\Property(property: 'name', type: 'string', example: 'John Doe', description: 'Full name of the user', minLength: 2, maxLength: 255),
                    new OA\Property(property: 'phone', type: 'string', example: '01234567890', description: 'Phone number (10-20 characters). Country code is optional - must match the phone used to receive OTP'),
                    new OA\Property(property: 'password', type: 'string', format: 'password', example: 'password123', description: 'User password (minimum 8 characters)', minLength: 8),
                    new OA\Property(property: 'password_confirmation', type: 'string', format: 'password', example: 'password123', description: 'Password confirmation (must match password)'),
                    new OA\Property(property: 'otp_code', type: 'string', example: '1234', description: '4-digit OTP code (must be verified)'),
                    new OA\Property(property: 'email', type: 'string', format: 'email', nullable: true, example: 'john@example.com', description: 'Optional email address'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'User registered successfully. User is automatically logged in. Returns user data with session cookie set.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Registration successful'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/User'),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Validation error - Phone already exists, invalid OTP, or invalid data format'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (5 requests per minute)'),
        ]
    )]
    public function register(RegisterWithOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $otpCode = $request->otp_code;

        // Find user by phone (should exist from send-otp step)
        $user = User::where('phone', $phone)->first();

        if (! $user) {
            throw ValidationException::withMessages([
                'phone' => ['messages.user_not_found'],
            ]);
        }

        // Verify OTP
        if (! $this->otpService->verifyOtp($user, $otpCode)) {
            throw ValidationException::withMessages([
                'otp_code' => ['messages.invalid_otp'],
            ]);
        }

        // Check if user is already registered
        if (! empty($user->name)) {
            throw ValidationException::withMessages([
                'phone' => ['messages.user_already_registered'],
            ]);
        }

        // Register the user
        $user = DB::transaction(function () use ($user, $request) {
            $user->update([
                'name' => $request->name,
                'email' => $request->email,
                'password' => $request->password,
                'type' => UserType::User,
            ]);

            return $user;
        });

        // Log in the user
        Auth::login($user);
        $request->session()->regenerate();

        return ApiResponse::created(new UserResource($user), 'messages.registration_successful');
    }

    #[OA\Post(
        path: '/auth/logout',
        summary: 'Logout authenticated user',
        description: 'Logout the currently authenticated user. Invalidates the session and regenerates the CSRF token. Requires authentication via session cookie.',
        tags: ['Authentication'],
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
        responses: [
            new OA\Response(
                response: 200,
                description: 'Logout successful',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Logout successful'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
        ]
    )]
    public function logout(Request $request): JsonResponse
    {
        Auth::logout();

        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return ApiResponse::success(null, 'messages.logout_successful');
    }

    #[OA\Get(
        path: '/auth/me',
        summary: 'Get authenticated user profile',
        description: 'Retrieve the profile information of the currently authenticated user. Returns user data including name, email, phone, type, and other profile information. Requires authentication via session cookie.',
        tags: ['Authentication'],
        security: [['session' => []]],
        responses: [
            new OA\Response(
                response: 200,
                description: 'User retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'User profile retrieved successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/User'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
        ]
    )]
    public function me(Request $request): JsonResponse
    {
        return ApiResponse::success(new UserResource($request->user()), 'messages.user_retrieved_successfully');
    }

    #[OA\Post(
        path: '/auth/fcm-token',
        summary: 'Update FCM token',
        description: 'Update the Firebase Cloud Messaging (FCM) token for the authenticated user. This token is used to send push notifications to the user\'s device. The token should be obtained from the Firebase SDK in the mobile app and sent to this endpoint after login or when the token changes.',
        tags: ['Authentication'],
        security: [['sanctum' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['fcm_token'],
                properties: [
                    new OA\Property(property: 'fcm_token', type: 'string', example: 'dXJhX2V4YW1wbGU6QWJjZGVmZ2hpams...', description: 'Firebase Cloud Messaging token'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'FCM token updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'FCM token updated successfully'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function updateFcmToken(UpdateFcmTokenRequest $request): JsonResponse
    {
        $user = $request->user();
        $user->update([
            'fcm_token' => $request->fcm_token,
        ]);

        return ApiResponse::success(null, 'FCM token updated successfully');
    }
}
