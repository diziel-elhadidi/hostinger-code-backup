<?php

namespace App\Http\Controllers\Driver;

use App\Enums\UserType;
use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\SendOtpRequest;
use App\Http\Requests\Auth\UpdateFcmTokenRequest;
use App\Http\Requests\Auth\VerifyOtpRequest;
use App\Http\Requests\Auth\RequestPasswordResetOtpRequest;
use App\Http\Requests\Auth\ResetPasswordWithOtpRequest;
use App\Http\Requests\Driver\DriverLoginRequest;
use App\Http\Requests\Driver\RegisterDriverRequest;
use App\Http\Resources\Driver\DriverResource;
use App\Models\Driver;
use App\Models\User;
use App\Services\Driver\DriverDocumentService;
use App\Services\Driver\DriverService;
use App\Services\Otp\OtpService;
use App\Support\DuplicateDatabaseEntryMapper;
use App\Support\DriverInternationalDocuments;
use App\Traits\ProcessesDriverDocuments;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use OpenApi\Attributes as OA;

class AuthController extends Controller
{
    use ProcessesDriverDocuments;

    public function __construct(
        private readonly DriverService $driverService,
        private readonly DriverDocumentService $documentService,
        private readonly OtpService $otpService
    ) {}

    #[OA\Post(
        path: '/driver/login',
        summary: 'Login driver with phone and password',
        description: 'Authenticate a driver using phone number and password. After successful authentication, a session is created and the session cookie is returned. This endpoint is rate-limited to 30 requests per minute per IP address.',
        tags: ['Drivers'],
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
                    new OA\Property(property: 'phone', type: 'string', example: '01234567890', description: 'Driver phone number (10-20 characters). Country code is optional - can include + for country code, -, spaces, parentheses'),
                    new OA\Property(property: 'password', type: 'string', format: 'password', example: 'password123', description: 'Driver password'),
                    new OA\Property(property: 'remember', type: 'boolean', example: false, description: 'Remember driver session'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Login successful. Driver is authenticated and session cookie is set.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Login successful'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Driver'),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Invalid credentials or validation error'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (30 requests per minute)'),
        ]
    )]
    public function login(DriverLoginRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $password = $request->password;
        $remember = $request->boolean('remember', false);

        $user = User::query()->forPhoneAndType($phone, UserType::Driver)->first();

        if (! $user) {
            throw ValidationException::withMessages([
                'phone' => ['messages.driver_login_phone_not_found'],
            ]);
        }

        if (! $user->password) {
            throw ValidationException::withMessages([
                'phone' => ['messages.login_password_not_set'],
            ]);
        }

        if (! Hash::check($password, $user->password)) {
            throw ValidationException::withMessages([
                'phone' => ['messages.login_password_incorrect'],
            ]);
        }

        if (! $user->driver) {
            throw ValidationException::withMessages([
                'phone' => ['messages.driver_profile_not_found'],
            ]);
        }

        // Update last active
        $user->driver->update(['last_active' => now()]);

        // Log in the driver
        Auth::login($user, $remember);
        $request->session()->regenerate();

        return ApiResponse::success(
            new DriverResource($user->driver->load('user')),
            'messages.login_successful'
        );
    }

    #[OA\Post(
        path: '/driver/send-otp',
        summary: 'Send OTP to driver phone number',
        description: 'Send a 4-digit OTP code to the provided phone number for driver authentication. Supports channel routing: set channel=whatsapp to send via WhatsApp, channel=sms to send via SMS (provider may be wired later). If the phone number is already registered as a driver, an OTP will be sent for login. If not registered, a temporary user record is created with type "driver" and the OTP can be used for registration. The OTP expires after 10 minutes. This endpoint is rate-limited to 30 requests per minute per IP address.',
        tags: ['Drivers'],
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
                            new OA\Property(property: 'otp_code', type: 'string', example: '1234', description: 'OTP code (for testing only)'),
                        ]),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function sendOtp(SendOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $channel = $request->input('channel', 'whatsapp');

        // Same phone may also have a separate app-user row; OTP targets the driver row only.
        $user = User::firstOrNew([
            'phone' => $phone,
            'type' => UserType::Driver->value,
        ]);

        if (! $user->exists) {
            $user->type = UserType::Driver;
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
        path: '/driver/password/request-otp',
        summary: 'Request driver password reset OTP',
        description: 'Send an OTP to the given driver phone number for password reset. Supports channel routing: whatsapp or sms. The phone must belong to a driver account.',
        tags: ['Drivers'],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['phone'],
                properties: [
                    new OA\Property(property: 'phone', type: 'string', example: '01234567890', description: 'Driver phone number'),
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
            new OA\Response(response: 422, description: 'Validation error - user not found / not driver account / invalid phone'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded'),
        ]
    )]
    public function requestPasswordResetOtp(RequestPasswordResetOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $channel = $request->input('channel', 'whatsapp');

        $user = User::query()->forPhoneAndType($phone, UserType::Driver)->first();
        if (! $user) {
            throw ValidationException::withMessages([
                'phone' => ['messages.user_not_found'],
            ]);
        }

        $otpResult = $this->otpService->sendOtp($user, $channel);
        if (! $otpResult['sms_sent']) {
            return ApiResponse::error('messages.otp_sms_failed', ['phone' => $phone], 500);
        }

        return ApiResponse::success([
            'phone' => $phone,
        ], 'messages.otp_sent_successfully');
    }

    #[OA\Post(
        path: '/driver/password/reset',
        summary: 'Reset driver password with OTP',
        description: 'Reset driver password using phone + otp_code + new password. Phone must belong to a driver account.',
        tags: ['Drivers'],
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
            new OA\Response(response: 422, description: 'Validation error - invalid OTP / OTP expired / not driver'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded'),
        ]
    )]
    public function resetPasswordWithOtp(ResetPasswordWithOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $otpCode = $request->otp_code;

        $user = User::query()->forPhoneAndType($phone, UserType::Driver)->first();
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

        $user->update([
            'password' => $request->password,
        ]);

        return ApiResponse::success(null, 'messages.password_reset_successful');
    }

    #[OA\Post(
        path: '/driver/verify-otp',
        summary: 'Verify OTP and login driver (optional step)',
        description: 'Verify the OTP code sent to the phone number. This is an optional step in the driver registration flow. The system verifies that the user account is of type "driver". If the phone number is already registered as a driver (has name and driver profile), the user will be automatically logged in, the driver\'s last_active timestamp is updated, and the OTP will be cleared. If not registered, the OTP verification will be successful but the OTP will NOT be cleared (so it can be used in the register endpoint). The OTP expires after 10 minutes. This endpoint is rate-limited to 30 requests per minute per IP address. Note: You can skip this step and go directly to /driver/register after sending OTP.',
        tags: ['Drivers'],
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
                description: 'OTP verified successfully. Driver logged in if already registered.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'OTP verified successfully'),
                        new OA\Property(property: 'data', type: 'object', properties: [
                            new OA\Property(property: 'driver', ref: '#/components/schemas/Driver', nullable: true),
                            new OA\Property(property: 'is_registered', type: 'boolean', example: true),
                        ]),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Invalid OTP code, OTP expired, or user is not a driver account'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (30 requests per minute)'),
        ]
    )]
    public function verifyOtp(VerifyOtpRequest $request): JsonResponse
    {
        $phone = $request->phone;
        $otpCode = $request->otp_code;

        $user = User::query()->forPhoneAndType($phone, UserType::Driver)->first();

        if (! $user) {
            throw ValidationException::withMessages([
                'phone' => ['messages.not_driver_account'],
            ]);
        }

        // Check if driver is registered (has name and driver profile)
        $isRegistered = ! empty($user->name) && $user->driver;

        // Verify OTP (don't clear if driver is not registered - they need it for registration)
        if (! $this->otpService->verifyOtp($user, $otpCode, $isRegistered)) {
            throw ValidationException::withMessages([
                'otp_code' => ['messages.invalid_otp'],
            ]);
        }

        // If driver is registered, log them in
        if ($isRegistered) {
            // Update last active
            $user->driver->update(['last_active' => now()]);

            Auth::login($user);
            $request->session()->regenerate();

            return ApiResponse::success([
                'driver' => new DriverResource($user->driver->load('user')),
                'is_registered' => true,
            ], 'messages.otp_verified_successfully');
        }

        // If not registered, return success but indicate registration is needed
        // OTP is NOT cleared, so driver can use it in register endpoint
        return ApiResponse::success([
            'driver' => null,
            'is_registered' => false,
        ], 'messages.otp_verified_please_register');
    }

    #[OA\Post(
        path: '/driver/register',
        summary: 'Register a new driver with OTP',
        description: 'Complete driver registration using phone number, password, and verified OTP. This is the final step in the driver registration flow. The driver must have received an OTP via /driver/send-otp first. The operation is performed within a database transaction. Creates both a User record (type: driver) and a Driver profile record. Can optionally upload multiple documents during registration using multipart/form-data format. Documents are processed in bulk if provided. Documents can also be uploaded separately after registration using POST /drivers/{driver}/documents. After successful registration, the driver is automatically logged in (session created), the driver\'s last_active timestamp is updated, and the OTP is cleared. The driver starts with status "pending" until documents are verified by an admin. This endpoint is rate-limited to 20 requests per minute per IP address. Phone numbers must be unique.',
        tags: ['Drivers'],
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
                new OA\MediaType(
                    mediaType: 'multipart/form-data',
                    schema: new OA\Schema(
                        required: ['name', 'phone', 'password', 'otp_code'],
                        properties: [
                            new OA\Property(property: 'name', type: 'string', example: 'John Doe'),
                            new OA\Property(property: 'phone', type: 'string', example: '01234567890', description: 'Phone number (10-20 characters). Country code is optional - must match the phone used to receive OTP'),
                            new OA\Property(property: 'password', type: 'string', format: 'password', example: 'password123', description: 'Driver password (minimum 8 characters)', minLength: 8),
                            new OA\Property(property: 'password_confirmation', type: 'string', format: 'password', example: 'password123', description: 'Password confirmation (must match password)'),
                            new OA\Property(property: 'otp_code', type: 'string', example: '1234', description: '4-digit OTP code'),
                            new OA\Property(property: 'email', type: 'string', format: 'email', nullable: true, example: 'driver@example.com'),
                            new OA\Property(property: 'photo_url', type: 'string', format: 'url', nullable: true),
                            new OA\Property(property: 'date_of_birth', type: 'string', format: 'date', nullable: true),
                            new OA\Property(property: 'gender', type: 'string', enum: ['male', 'female', 'other'], nullable: true),
                            new OA\Property(property: 'address', type: 'string', nullable: true, description: 'Driver address (text field)'),
                            new OA\Property(property: 'city', type: 'string', nullable: true),
                            new OA\Property(property: 'state', type: 'string', nullable: true),
                            new OA\Property(property: 'postal_code', type: 'string', nullable: true),
                            new OA\Property(property: 'country', type: 'string', nullable: true),
                            new OA\Property(property: 'governorate_id', type: 'integer', nullable: true, description: 'Governorate ID (exists in governorates table)'),
                            new OA\Property(
                                property: 'driver_type',
                                type: 'string',
                                nullable: true,
                                description: 'نوع السائق: محلي، دولي، كلاهما، أو بالإنجليزية local / international / both. إذا وُجد دولي أو كلاهما يجب إرفاق passport_file و residence_permit_file.',
                                maxLength: 50
                            ),
                            new OA\Property(property: 'passport_file', type: 'string', format: 'binary', nullable: true, description: 'Required for international/both unless `documents[n].type` = `passport` with a file. Max 10MB.'),
                            new OA\Property(property: 'residence_permit_file', type: 'string', format: 'binary', nullable: true, description: 'Required for international/both unless `documents[n].type` = `residence_permit` with a file — الإقامة.'),
                            new OA\Property(property: 'national_id', type: 'string', nullable: true, description: 'National ID number', maxLength: 20),
                            new OA\Property(property: 'emergency_contact_name', type: 'string', nullable: true),
                            new OA\Property(property: 'emergency_contact_phone', type: 'string', nullable: true),
                            new OA\Property(property: 'license_number', type: 'string', nullable: true),
                            new OA\Property(property: 'license_class', type: 'string', nullable: true),
                            new OA\Property(property: 'license_type', type: 'string', nullable: true),
                            new OA\Property(property: 'license_degree', type: 'string', nullable: true, description: 'License degree', maxLength: 50),
                            new OA\Property(property: 'license_issue_date', type: 'string', format: 'date', nullable: true),
                            new OA\Property(property: 'license_expiry_date', type: 'string', format: 'date', nullable: true),
                            new OA\Property(property: 'license_issuing_state', type: 'string', nullable: true),
                            new OA\Property(property: 'license_issuing_country', type: 'string', nullable: true),
                            new OA\Property(
                                property: 'documents',
                                type: 'array',
                                description: 'Optional array of documents to upload during registration. Format: documents[0][file], documents[0][type], documents[0][category], etc. Can also upload separately after registration.',
                                items: new OA\Items(
                                    type: 'object',
                                    properties: [
                                        new OA\Property(property: 'file', type: 'string', format: 'binary', description: 'Document file (PDF, JPG, PNG, DOC, DOCX, max 10MB)'),
                                        new OA\Property(property: 'type', type: 'string', enum: ['drivers_license', 'vehicle_registration', 'insurance_certificate', 'background_check', 'drug_test', 'vehicle_inspection', 'profile_photo', 'vehicle_photo', 'bank_statement', 'tax_document', 'identity_proof', 'address_proof', 'medical_certificate', 'commercial_license', 'vehicle_permit', 'passport', 'residence_permit', 'other']),
                                        new OA\Property(property: 'category', type: 'string', nullable: true),
                                        new OA\Property(property: 'document_number', type: 'string', nullable: true),
                                        new OA\Property(property: 'issue_date', type: 'string', format: 'date', nullable: true),
                                        new OA\Property(property: 'expiry_date', type: 'string', format: 'date', nullable: true),
                                        new OA\Property(property: 'issuing_authority', type: 'string', nullable: true),
                                        new OA\Property(property: 'is_required', type: 'boolean', nullable: true),
                                        new OA\Property(property: 'is_sensitive', type: 'boolean', nullable: true),
                                    ]
                                )
                            ),
                        ]
                    )
                ),
            ]
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Driver registered successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Driver registration successful'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Driver'),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Validation error - Phone already exists, invalid OTP, driver already registered, or invalid data format'),
            new OA\Response(response: 429, description: 'Too many requests - Rate limit exceeded (20 requests per minute)'),
        ]
    )]
    public function register(RegisterDriverRequest $request): JsonResponse
    {
        $data = $request->validated();
        $phone = $data['phone'];
        $otpCode = $data['otp_code'];

        $user = User::query()->forPhoneAndType($phone, UserType::Driver)->first();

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
        if (! empty($user->name) && $user->driver) {
            throw ValidationException::withMessages([
                'phone' => ['messages.driver_already_registered'],
            ]);
        }

        try {
            return DB::transaction(function () use ($user, $data, $request) {
            // Extract documents if provided
            $documents = $data['documents'] ?? [];
            unset($data['documents'], $data['otp_code'], $data['passport_file'], $data['residence_permit_file']);
            $documents = DriverInternationalDocuments::mergeUploadedFiles($request, $documents);

            // Update user with driver type
            $user->update([
                'name' => $data['name'],
                'email' => $data['email'] ?? null,
                'password' => $data['password'],
                'type' => UserType::Driver,
                'phone' => $data['phone'],
                'photo_url' => $data['photo_url'] ?? null,
                'date_of_birth' => $data['date_of_birth'] ?? null,
                'gender' => $data['gender'] ?? null,
                'city' => $data['city'] ?? null,
                'state' => $data['state'] ?? null,
                'postal_code' => $data['postal_code'] ?? null,
                'country' => $data['country'] ?? null,
            ]);

            // Create driver profile if doesn't exist
            $driver = $user->driver ?? $this->driverService->create([
                'user_id' => $user->id,
                'address' => $data['address'] ?? null,
                'governorate_id' => $data['governorate_id'] ?? null,
                'driver_type' => $data['driver_type'] ?? null,
                'national_id' => $data['national_id'] ?? null,
                'emergency_contact_name' => $data['emergency_contact_name'] ?? null,
                'emergency_contact_phone' => $data['emergency_contact_phone'] ?? null,
                'license_number' => $data['license_number'] ?? null,
                'license_class' => $data['license_class'] ?? null,
                'license_type' => $data['license_type'] ?? null,
                'license_degree' => $data['license_degree'] ?? null,
                'license_issue_date' => $data['license_issue_date'] ?? null,
                'license_expiry_date' => $data['license_expiry_date'] ?? null,
                'license_issuing_state' => $data['license_issuing_state'] ?? null,
                'license_issuing_country' => $data['license_issuing_country'] ?? null,
            ]);

            // Upload documents if provided
            if (! empty($documents)) {
                $this->processDriverDocuments($driver, $documents, $this->documentService);
            }

            // Update last active
            $driver->update(['last_active' => now()]);

            Auth::login($user);
            $request->session()->regenerate();

            return ApiResponse::created(
                new DriverResource($driver->load(['user', 'documents'])),
                'messages.driver_registration_successful'
            );
        });
        } catch (QueryException $e) {
            $mapped = DuplicateDatabaseEntryMapper::toValidationException($e);
            if ($mapped !== null) {
                throw $mapped;
            }
            throw $e;
        }
    }

    #[OA\Post(
        path: '/driver/logout',
        summary: 'Logout authenticated driver',
        description: 'Logout the currently authenticated driver. Invalidates the session and regenerates the CSRF token. Requires authentication via session cookie.',
        tags: ['Drivers'],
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
        path: '/driver/me',
        summary: 'Get authenticated driver profile',
        description: 'Retrieve the complete profile information of the currently authenticated driver. Returns driver data including user information, driver profile details, license information, status, availability, ratings, earnings, and uploaded documents. Requires authentication via session cookie. Only accessible by users with type "driver".',
        tags: ['Drivers'],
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
                description: 'Driver profile retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Driver profile retrieved successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Driver'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'User is not a driver'),
        ]
    )]
    public function me(Request $request): JsonResponse
    {
        $user = Auth::user();

        if (! $user->isDriver() || ! $user->driver) {
            return ApiResponse::forbidden('messages.user_not_driver');
        }

        return ApiResponse::success(new DriverResource($user->driver->load('user')), 'messages.driver_retrieved_successfully');
    }

    #[OA\Post(
        path: '/driver/fcm-token',
        summary: 'Update FCM token for driver',
        description: 'Update the Firebase Cloud Messaging (FCM) token for the authenticated driver. This token is used to send push notifications to the driver\'s device. The token should be obtained from the Firebase SDK in the mobile app and sent to this endpoint after login or when the token changes.',
        tags: ['Drivers'],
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
            new OA\Response(response: 403, description: 'User is not a driver'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function updateFcmToken(UpdateFcmTokenRequest $request): JsonResponse
    {
        $user = Auth::user();

        if (! $user->isDriver()) {
            return ApiResponse::forbidden('messages.user_not_driver');
        }

        $user->update([
            'fcm_token' => $request->fcm_token,
        ]);

        return ApiResponse::success(null, 'FCM token updated successfully');
    }
}
