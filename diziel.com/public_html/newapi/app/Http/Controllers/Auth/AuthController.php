<?php

namespace App\Http\Controllers\Auth;

use App\Enums\User\IdVerificationStatus;
use App\Enums\UserType;
use App\Helpers\ApiResponse;
use App\Helpers\ImageUrlHelper;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\ApiLoginRequest;
use App\Http\Requests\Auth\PendingUserVerificationStatusRequest;
use App\Http\Requests\Auth\RegisterWithOtpRequest;
use App\Http\Requests\Auth\UploadNationalIdBeforeLoginRequest;
use App\Http\Requests\Auth\RequestPasswordResetOtpRequest;
use App\Http\Requests\Auth\SendOtpRequest;
use App\Http\Requests\Auth\ResetPasswordWithOtpRequest;
use App\Http\Requests\Auth\UpdateFcmTokenRequest;
use App\Http\Requests\Auth\VerifyOtpRequest;
use App\Http\Resources\User\UserResource;
use App\Models\Country;
use App\Models\Governorate;
use App\Models\User;
use App\Services\Otp\OtpService;
use App\Services\User\UserNationalIdService;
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
        private readonly OtpService $otpService,
        private readonly UserNationalIdService $userNationalIdService,
    ) {}

    #[OA\Post(
        path: '/auth/send-otp',
        summary: 'Send OTP to phone number',
        description: 'Send a 4-digit OTP code to the provided phone number for user authentication. Supports channel routing: set channel=whatsapp to send via WhatsApp, channel=sms to send via SMS (provider may be wired later). If the phone number is already registered, an OTP will be sent for login. If not registered, a temporary user record is created and the OTP can be used for registration. The OTP expires after 10 minutes. This endpoint is rate-limited to 30 requests per minute per IP address.',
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
                    new OA\Property(property: 'channel', type: 'string', nullable: true, enum: ['whatsapp', 'sms'], example: 'whatsapp', description: 'Delivery channel. Default: whatsapp'),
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
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (30 requests per minute)'),
        ]
    )]
    public function sendOtp(SendOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $channel = $request->input('channel', 'whatsapp');

        // Find user by phone or create a temporary user record
        $user = User::firstOrNew([
            'phone' => $phone,
            'type' => UserType::User->value,
        ]);

        // If user doesn't exist, set default values
        if (! $user->exists) {
            $user->type = UserType::User;
            $user->id_verification_status = IdVerificationStatus::NotSubmitted;
            $user->save();
        }

        // Send OTP
        $otpResult = $this->otpService->sendOtp($user, $channel);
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
        path: '/auth/password/request-otp',
        summary: 'Request password reset OTP',
        description: 'Send an OTP to the given phone number for password reset. Uses the same OTP mechanism (expires in 10 minutes). Supports channel routing: whatsapp or sms.',
        tags: ['Authentication'],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['phone'],
                properties: [
                    new OA\Property(property: 'phone', type: 'string', example: '01234567890', description: 'Phone number associated with the account'),
                    new OA\Property(property: 'channel', type: 'string', nullable: true, enum: ['whatsapp', 'sms'], example: 'whatsapp', description: 'Delivery channel. Default: whatsapp'),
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
                        ]),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Validation error - user not found or invalid phone'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded'),
        ]
    )]
    public function requestPasswordResetOtp(RequestPasswordResetOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $channel = $request->input('channel', 'whatsapp');

        $user = User::query()->forPhoneAndType($phone, UserType::User)->first();
        if (! $user) {
            throw ValidationException::withMessages([
                'phone' => ['messages.user_not_found'],
            ]);
        }

        // Send OTP for password reset (same OTP mechanism)
        $otpResult = $this->otpService->sendOtp($user, $channel);
        if (! $otpResult['sms_sent']) {
            return ApiResponse::error('messages.otp_sms_failed', ['phone' => $phone], 500);
        }

        return ApiResponse::success([
            'phone' => $phone,
        ], 'messages.otp_sent_successfully');
    }

    #[OA\Post(
        path: '/auth/password/reset',
        summary: 'Reset password with OTP',
        description: 'Reset the account password using phone + otp_code + new password. OTP must be valid and not expired.',
        tags: ['Authentication'],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['phone', 'otp_code', 'password', 'password_confirmation'],
                properties: [
                    new OA\Property(property: 'phone', type: 'string', example: '01234567890'),
                    new OA\Property(property: 'otp_code', type: 'string', example: '1234', description: '4-digit OTP code'),
                    new OA\Property(property: 'password', type: 'string', format: 'password', example: 'NewPass1234', minLength: 8),
                    new OA\Property(property: 'password_confirmation', type: 'string', format: 'password', example: 'NewPass1234'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Password reset successful',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Password reset successful'),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Validation error - invalid OTP, OTP expired, or invalid password'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded'),
        ]
    )]
    public function resetPasswordWithOtp(ResetPasswordWithOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $otpCode = $request->otp_code;

        $user = User::query()->forPhoneAndType($phone, UserType::User)->first();
        if (! $user) {
            throw ValidationException::withMessages([
                'phone' => ['messages.user_not_found'],
            ]);
        }

        if (! $this->otpService->verifyOtp($user, $otpCode)) {
            throw ValidationException::withMessages([
                'otp_code' => ['messages.invalid_otp'],
            ]);
        }

        // Update password (hashed cast will hash it)
        $user->update([
            'password' => $request->password,
        ]);

        return ApiResponse::success(null, 'messages.password_reset_successful');
    }

    #[OA\Post(
        path: '/auth/login',
        summary: 'Login with phone and password',
        description: 'Authenticate using phone + password or email + password. Accepts app users (`user`), organization primary admin (`tenantAdmin`), extra org dashboard users (`admin`), and `superAdmin`. Drivers must use **POST /driver/login**. Phone matching accepts common variants (e.g. +2010… vs 010…). Regular app users need id_verification_status=verified before login. Session cookie on success. Rate-limited to 30/min per IP.',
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
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (30 requests per minute)'),
        ]
    )]
    public function login(ApiLoginRequest $request): JsonResponse
    {
        $password = $request->password;
        $remember = $request->boolean('remember', false);

        $field = $request->filled('phone') ? 'phone' : 'email';

        $user = null;
        if ($field === 'phone') {
            // App users, tenant/org admins, super admin — not drivers (use /driver/login).
            $user = User::findForAuthLoginByPhone($request->phone);
        } else {
            $user = User::where('email', $request->email)->first();
        }

        if (! $user) {
            $messageKey = $field === 'phone'
                ? 'messages.login_phone_not_found'
                : 'messages.login_email_not_found';
            throw ValidationException::withMessages([
                $field => [$messageKey],
            ]);
        }

        if (! $user->password) {
            throw ValidationException::withMessages([
                $field => ['messages.login_password_not_set'],
            ]);
        }

        if (! Hash::check($password, $user->password)) {
            throw ValidationException::withMessages([
                $field => ['messages.login_password_incorrect'],
            ]);
        }

        if ($user->isUser() && $user->id_verification_status !== IdVerificationStatus::Verified) {
            throw ValidationException::withMessages([
                $field => ['messages.login_identity_not_verified'],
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
        description: 'Verify the OTP code sent to the phone number. If the phone number is already registered (has name), the user is logged in only when identity verification is approved (same rule as /auth/login). If not registered, the OTP is verified but not cleared so it can be used in /auth/register. OTP expires after 10 minutes. Rate-limited to 30 requests per minute per IP address.',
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
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (30 requests per minute)'),
        ]
    )]
    public function verifyOtp(VerifyOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $otpCode = $request->otp_code;

        $user = User::query()->forPhoneAndType($phone, UserType::User)->first();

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

        // If user is registered, log them in only when identity is verified (same rule as password login)
        if ($isRegistered) {
            if ($user->isUser() && $user->id_verification_status !== IdVerificationStatus::Verified) {
                throw ValidationException::withMessages([
                    'phone' => ['messages.login_identity_not_verified'],
                ]);
            }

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
        description: 'Complete user registration using phone number, password, and verified OTP. The account is created with id_verification_status=pending until an admin approves via POST /users/{user}/verify or POST /users/{user}/national-id/verify. Optional: profile fields and national ID images (multipart: national_id_front + national_id_back). No session is created — the user cannot log in until identity is verified. Upload ID images with POST /auth/upload-national-id (phone+password) if not sent at registration. Rate-limited to 30/min.',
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
            content: [
                'application/json' => new OA\JsonContent(
                    required: ['name', 'phone', 'password', 'otp_code'],
                    properties: [
                        new OA\Property(property: 'name', type: 'string', example: 'John Doe'),
                        new OA\Property(property: 'phone', type: 'string', example: '01234567890'),
                        new OA\Property(property: 'password', type: 'string', format: 'password', example: 'password123'),
                        new OA\Property(property: 'password_confirmation', type: 'string', format: 'password', example: 'password123'),
                        new OA\Property(property: 'otp_code', type: 'string', example: '1234'),
                        new OA\Property(property: 'email', type: 'string', format: 'email', nullable: true, description: 'Optional. If omitted or blank, set to {user_id}@domain (see config app.placeholder_user_email_domain, default dizil.com).'),
                        new OA\Property(property: 'country', type: 'string', nullable: true),
                        new OA\Property(property: 'city', type: 'string', nullable: true),
                        new OA\Property(property: 'state', type: 'string', nullable: true),
                        new OA\Property(property: 'address', type: 'string', nullable: true),
                        new OA\Property(property: 'postal_code', type: 'string', nullable: true),
                        new OA\Property(property: 'date_of_birth', type: 'string', format: 'date', nullable: true),
                        new OA\Property(property: 'gender', type: 'string', enum: ['male', 'female', 'other'], nullable: true),
                        new OA\Property(property: 'country_id', type: 'integer', nullable: true, example: 1, description: 'Resolved to country name on user profile'),
                        new OA\Property(property: 'governorate_id', type: 'integer', nullable: true, example: 2, description: 'Resolved to city field; must belong to country_id when both sent'),
                        new OA\Property(property: 'national_id', type: 'string', nullable: true, example: '29001010101010', description: 'National ID number (digits only)'),
                    ]
                ),
                'multipart/form-data' => new OA\MediaType(
                    mediaType: 'multipart/form-data',
                    schema: new OA\Schema(
                        required: ['name', 'phone', 'password', 'otp_code'],
                        properties: [
                            new OA\Property(property: 'name', type: 'string'),
                            new OA\Property(property: 'phone', type: 'string'),
                            new OA\Property(property: 'password', type: 'string', format: 'password'),
                            new OA\Property(property: 'password_confirmation', type: 'string', format: 'password'),
                            new OA\Property(property: 'otp_code', type: 'string'),
                            new OA\Property(property: 'email', type: 'string', format: 'email', nullable: true, description: 'Optional; if empty, {user_id}@placeholder domain'),
                            new OA\Property(property: 'country', type: 'string', nullable: true),
                            new OA\Property(property: 'city', type: 'string', nullable: true),
                            new OA\Property(property: 'state', type: 'string', nullable: true),
                            new OA\Property(property: 'address', type: 'string', nullable: true),
                            new OA\Property(property: 'postal_code', type: 'string', nullable: true),
                            new OA\Property(property: 'date_of_birth', type: 'string', format: 'date', nullable: true),
                            new OA\Property(property: 'gender', type: 'string', enum: ['male', 'female', 'other'], nullable: true),
                            new OA\Property(property: 'country_id', type: 'integer', nullable: true),
                            new OA\Property(property: 'governorate_id', type: 'integer', nullable: true),
                            new OA\Property(property: 'national_id', type: 'string', nullable: true),
                            new OA\Property(property: 'national_id_front', type: 'string', format: 'binary', nullable: true, description: 'Send together with national_id_back'),
                            new OA\Property(property: 'national_id_back', type: 'string', format: 'binary', nullable: true),
                        ]
                    )
                ),
            ]
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'User registered successfully. No session — user must wait for admin identity verification before POST /auth/login.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Registration successful'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/User'),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Validation error - Phone already exists, invalid OTP, or invalid data format'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (30 requests per minute)'),
        ]
    )]
    public function register(RegisterWithOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $otpCode = $request->otp_code;

        // Find user by phone (should exist from send-otp step)
        $user = User::query()->forPhoneAndType($phone, UserType::User)->first();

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
            $emailInput = $request->input('email');
            $email = (is_string($emailInput) && trim($emailInput) !== '')
                ? trim($emailInput)
                : null;
            if ($email === null) {
                $domain = (string) config('app.placeholder_user_email_domain', 'dizil.com');
                $domain = ltrim($domain, '@');
                $email = $user->id.'@'.$domain;
            }

            $payload = [
                'name' => $request->name,
                'email' => $email,
                'password' => $request->password,
                'type' => UserType::User,
                // Await admin approval (dashboard) like drivers pending verification
                'id_verification_status' => IdVerificationStatus::Pending,
            ];

            $preferAr = str_starts_with(app()->getLocale(), 'ar');

            if ($request->filled('country_id')) {
                $country = Country::query()->find($request->integer('country_id'));
                if ($country !== null) {
                    $payload['country'] = $preferAr
                        ? ($country->name_ar ?: $country->name_en)
                        : ($country->name_en ?: $country->name_ar);
                }
            }

            if ($request->filled('governorate_id')) {
                $governorate = Governorate::query()->find($request->integer('governorate_id'));
                if ($governorate !== null) {
                    $payload['city'] = $preferAr
                        ? ($governorate->name_ar ?: $governorate->name_en)
                        : ($governorate->name_en ?: $governorate->name_ar);
                }
            }

            foreach (['country', 'city', 'state', 'address', 'postal_code', 'date_of_birth', 'gender', 'national_id'] as $field) {
                if ($request->filled($field)) {
                    $payload[$field] = $request->input($field);
                }
            }

            $user->update($payload);

            if ($request->hasFile('national_id_front') && $request->hasFile('national_id_back')) {
                $this->userNationalIdService->upload(
                    $user,
                    $request->file('national_id_front'),
                    $request->file('national_id_back')
                );
            }

            return $user->fresh();
        });

        return ApiResponse::created(new UserResource($user), 'messages.registration_pending_verification');
    }

    #[OA\Post(
        path: '/auth/upload-national-id',
        summary: 'Upload national ID before login (pending users)',
        description: 'For registered app users who are not verified yet: authenticate with phone + password and upload ID front/back. No session is created. Use when registration did not include images. Rate-limited to 30 requests per minute per IP.',
        tags: ['Authentication'],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(
                    required: ['phone', 'password', 'front_image', 'back_image'],
                    properties: [
                        new OA\Property(property: 'phone', type: 'string'),
                        new OA\Property(property: 'password', type: 'string', format: 'password'),
                        new OA\Property(property: 'front_image', type: 'string', format: 'binary'),
                        new OA\Property(property: 'back_image', type: 'string', format: 'binary'),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Uploaded; status pending for admin review'),
            new OA\Response(response: 422, description: 'Validation or wrong credentials'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (30 requests per minute)'),
        ]
    )]
    public function uploadNationalIdBeforeLogin(UploadNationalIdBeforeLoginRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $user = User::query()->forPhoneAndType($phone, UserType::User)->first();

        if (! $user || empty($user->name)) {
            throw ValidationException::withMessages([
                'phone' => ['messages.user_not_found'],
            ]);
        }

        if (! $user->password || ! Hash::check($request->password, $user->password)) {
            throw ValidationException::withMessages([
                'password' => ['messages.login_password_incorrect'],
            ]);
        }

        if ($user->id_verification_status === IdVerificationStatus::Verified) {
            return ApiResponse::success(
                $this->pendingUserNationalIdPayload($user),
                'messages.national_id_already_verified'
            );
        }

        $user = $this->userNationalIdService->upload(
            $user,
            $request->file('front_image'),
            $request->file('back_image')
        );

        return ApiResponse::success(
            $this->pendingUserNationalIdPayload($user),
            'messages.national_id_uploaded_successfully'
        );
    }

    #[OA\Post(
        path: '/auth/verification-status',
        summary: 'Check identity verification status before login',
        description: 'Returns id_verification_status and ID image URLs using phone + password. For the waiting screen in the app; does not create a session. Rate-limited to 120 requests per minute per IP (polling-friendly).',
        tags: ['Authentication'],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['phone', 'password'],
                properties: [
                    new OA\Property(property: 'phone', type: 'string'),
                    new OA\Property(property: 'password', type: 'string', format: 'password'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'OK'),
            new OA\Response(response: 422, description: 'Invalid credentials'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (120 requests per minute)'),
        ]
    )]
    public function verificationStatus(PendingUserVerificationStatusRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $user = User::query()->forPhoneAndType($phone, UserType::User)->first();

        if (! $user || empty($user->name)) {
            throw ValidationException::withMessages([
                'phone' => ['messages.user_not_found'],
            ]);
        }

        if (! $user->password || ! Hash::check($request->password, $user->password)) {
            throw ValidationException::withMessages([
                'password' => ['messages.login_password_incorrect'],
            ]);
        }

        $user->loadMissing(['idVerifier:id,name,email']);

        return ApiResponse::success(
            $this->pendingUserNationalIdPayload($user),
            'messages.national_id_status_retrieved'
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function pendingUserNationalIdPayload(User $user): array
    {
        return [
            'id_verification_status' => $user->id_verification_status?->value,
            'national_id_front_url' => ImageUrlHelper::normalize($user->national_id_front_path),
            'national_id_back_url' => ImageUrlHelper::normalize($user->national_id_back_path),
            'id_rejection_reason' => $user->id_rejection_reason,
            'id_verified_at' => $user->id_verified_at?->toIso8601String(),
        ];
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
        $user = $request->user();
        $user->loadMissing(['organization', 'roles.permissions', 'idVerifier:id,name,email']);

        return ApiResponse::success(new UserResource($user), 'messages.user_retrieved_successfully');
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
